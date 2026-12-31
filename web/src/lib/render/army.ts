import { Group } from 'three';
import { armsOf, type Arms } from '#lib/data/arms.ts';
import type { WorldDocument } from '#lib/data/contract.ts';
import type { History, Moment } from '#lib/data/history.ts';
import { loadSpot } from '#lib/data/world.ts';
import type { Camera } from './camera.ts';
import { hash } from './cells.ts';
import { CART, LIFE_STRIDE, lifeMeshes, PACK, RIDER, SOLDIER, type Life } from './life.ts';
import type { Shared } from './space.ts';

/* Armies on the march (TIME-030): those who began a war walk along the road nearest to where the map's arrow points, under their realm's colours. */

/** How far behind the border a march begins at most, map units; how many wars are drawn. */
const [MARCH, MARCHES] = [70, 8];
/** Of so many people, one marches; how few and how many are drawn. */
const [ONE_IN, FEWEST, MOST] = [100, 40, 600];
/** From this close their road is asked for, and they are drawn, metres a pixel. */
const [ASKED, SEEN] = [250, 1.2];
/** Metres they walk in a second, and between two heights of the ground that are looked up. */
const [PACE, STEP] = [1.2, 8];

/** Where an army goes, from and to (map units), whose it is and how many march. */
export interface March {
	from: [number, number];
	to: [number, number];
	arms: Arms;
	men: number;
	/** What they know (0 to 5): who rides, and what they carry. */
	craft: number;
	/** The war, by its place in the history's list. */
	war: number;
	/** The road they are on, once the engine has told: flat [x, y, ...], map units, the way they go; empty if there is none near by. */
	road?: number[];
}

const middle = (at: number[]) => {
	const sum = [0, 1].map((k) => at.reduce((s, v, i) => (i % 2 === k ? s + v : s), 0));
	return [(2 * sum[0]) / at.length, (2 * sum[1]) / at.length] as const;
};

/** The march of a war between lands (flat [x, y, ...]): out of the middle of `ours`, over the nearest of `theirs`, and further towards their middle as the war goes on (`done` 0 to 1); or to its great `battle` while that is still to come. */
export function march(
	ours: number[],
	theirs: number[],
	done: number,
	battle?: number[]
): Pick<March, 'from' | 'to'> {
	const [a, b] = [middle(ours), middle(theirs)];
	let front: [number, number] = [theirs[0], theirs[1]];
	const away = ([x, y]: readonly [number, number]) => Math.hypot(x - a[0], y - a[1]);
	for (let i = 2; i < theirs.length; i += 2)
		if (away([theirs[i], theirs[i + 1]]) < away(front)) front = [theirs[i], theirs[i + 1]];
	if (battle) front = [battle[0], battle[1]];
	const back = Math.min(1, MARCH / Math.max(1, away(front)));
	const on = battle ? 0 : 0.2 + 0.5 * done;
	return {
		from: [front[0] + (a[0] - front[0]) * back, front[1] + (a[1] - front[1]) * back],
		to: [front[0] + (b[0] - front[0]) * on, front[1] + (b[1] - front[1]) * on]
	};
}

/**
 * Who marches in a column of so many: metres behind its head and to the right of its middle, what they are, and a look (from
 * 0.9 up: they carry the banner). Riders first, where they have horses; then those on foot, four abreast; then the baggage.
 */
export function column(men: number, craft: number): [number, number, number, number][] {
	const out: [number, number, number, number][] = [];
	const luck = (k: number) => (hash(k, men, 91) >>> 0) / 2 ** 32;
	const look = (k: number) => 0.9 * luck(k);
	const riders = craft > 2.4 ? 2 * Math.ceil(men * 0.05) : 0;
	let back = 0;
	for (let k = 0; k < riders; k++) {
		out.push([back + 0.6 * luck(k + 999), k % 2 ? 1 : -1, RIDER, k < 2 ? 0.95 : look(k)]);
		if (k % 2) back += 3.6;
	}
	for (let k = 0; k < men - riders; k++) {
		const [rank, lane] = [Math.floor(k / 4), k % 4];
		const bearer = rank % 20 === 0 && lane === 1;
		out.push([
			back + 1.9 * rank + 0.7 * luck(k + 5000),
			0.95 * (lane - 1.5) + 0.3 * (luck(k + 7000) - 0.5),
			SOLDIER,
			bearer ? 0.95 : look(k + 3000)
		]);
	}
	back += 1.9 * Math.ceil((men - riders) / 4) + 8;
	const train = craft > 1.75 ? CART : PACK;
	if (craft > 0.9)
		for (let k = 0; k < men / 40; k++) out.push([back + 8 * k, 0, train, look(k + 9000)]);
	return out;
}

/** The armies of a moment. The one nearest to the point looked at is there to be seen. */
export class Armies {
	readonly group = new Group();
	/** The greatest wars of the moment. */
	marches: March[] = [];
	/** How many roads are known: the map's signs move when one is. */
	known = 0;
	private shown?: March;
	private life?: Life;
	private rows = new Float32Array();
	private men: [number, number, number, number][] = [];
	/** Along the road: metres walked at each of its points, and the ground's height every STEP metres. */
	private walked: number[] = [];
	private heights: number[] = [];
	private looked = 0;

	constructor(
		private readonly world: WorldDocument,
		private readonly shared: Shared,
		private readonly heightAt: (x: number, y: number) => number
	) {}

	tell(history: History, now: Moment): void {
		const { sites } = this.world.mesh;
		const lands = new Map<number, { at: number[]; people: number; craft: number }>();
		now.realm.forEach((realm, c) => {
			if (realm < 0) return;
			if (!lands.has(realm)) lands.set(realm, { at: [], people: 0, craft: 0 });
			const land = lands.get(realm)!;
			land.at.push(sites[2 * c], sites[2 * c + 1]);
			land.people += now.people[c];
			land.craft = Math.max(land.craft, now.craft[c]);
		});
		this.marches = history
			.wars(now.year)
			.sort((a, b) => b.dead - a.dead)
			.flatMap((war) => {
				const { attacker, defender, from, to } = war;
				const [fought, field] = war.battle;
				const [ours, theirs] = [lands.get(attacker), lands.get(defender)];
				if (!ours || !theirs) return [];
				return [
					{
						...march(
							ours.at,
							theirs.at,
							(now.year - from) / Math.max(1, to - from),
							fought >= now.year ? sites.slice(2 * field, 2 * field + 2) : undefined
						),
						war: history.doc.wars.indexOf(war),
						arms: armsOf(history.doc, history.hues, attacker, now.year),
						men: Math.round(Math.min(MOST, Math.max(FEWEST, ours.people / ONE_IN))),
						craft: ours.craft
					}
				];
			})
			.slice(0, MARCHES);
	}

	/** `settled`: the ground is there, so the engine is free to be asked for roads. */
	update(camera: Camera, settled: boolean): void {
		this.group.visible = false;
		if (camera.mpp > ASKED) return;
		const away = ([x, y]: number[]) => Math.hypot(x - camera.x, y - camera.y);
		const reach = 40 + (1.5 * camera.distance) / camera.metresPerUnit;
		for (const march of this.marches)
			if (settled && !march.road && away(march.to) < reach) {
				march.road = [];
				const [x, y] = march.to.map(Math.round);
				void loadSpot(this.world.seed, `roads/${x}/${y}`).then((road) => {
					const [[ax, ay], [bx, by]] = [march.from, march.to];
					const on = (road.at(-2)! - road[0]) * (bx - ax) + (road.at(-1)! - road[1]) * (by - ay);
					march.road =
						on < 0 ? road.map((_, i) => road[road.length - 2 - 2 * (i >> 1) + (i & 1)]) : road;
					this.known++;
				});
			}
		if (camera.mpp > SEEN) return;
		const near = this.marches
			.filter(({ road }) => road?.length)
			.sort((a, b) => away(a.road!) - away(b.road!))[0];
		if (!near) return;
		if (near !== this.shown) this.raise(near);
		this.group.visible = true;
		this.walk(near.road!, camera);
	}

	/** Draws up the column of `march`. */
	private raise(march: March): void {
		this.shown = march;
		this.life?.destroy();
		this.group.clear();
		this.men = column(march.men, march.craft);
		this.rows = new Float32Array(this.men.length * LIFE_STRIDE);
		this.life = lifeMeshes(this.shared, this.rows);
		this.life.dress(march.arms);
		this.group.add(this.life.group);
		const metres = 1000 * this.world.map.kilometresPerUnit;
		this.walked = [0];
		const road = march.road!;
		for (let i = 2; i < road.length; i += 2)
			this.walked.push(
				this.walked.at(-1)! + metres * Math.hypot(road[i] - road[i - 2], road[i + 1] - road[i - 1])
			);
		this.looked = 0;
	}

	/** Moves everyone on to where they are now. */
	private walk(road: number[], camera: Camera): void {
		const { rows, walked, men } = this;
		const metres = camera.metresPerUnit;
		const far = walked.at(-1)!;
		/** Where the road is after `s` metres, and which way it runs. */
		const spot = (s: number) => {
			let i = 1;
			while (i < walked.length - 1 && walked[i] < s) i++;
			const [x, y] = [road[2 * i - 2], road[2 * i - 1]];
			const [dx, dy] = [road[2 * i] - x, road[2 * i + 1] - y];
			const [t, l] = [(s - walked[i - 1]) / (walked[i] - walked[i - 1]), Math.hypot(dx, dy)];
			return [x + t * dx, y + t * dy, dx / l, dy / l];
		};
		// The ground sharpens as tiles arrive.
		if (this.looked++ % 40 === 0)
			this.heights = Array.from({ length: Math.ceil(far / STEP) + 1 }, (_, k) => {
				const [x, y] = spot(Math.min(far, k * STEP));
				return this.heightAt(x, y);
			});
		const length = men.at(-1)![0];
		let nearest = Infinity;
		// They come from beyond one end of the road and leave by the other; at first they are halfway.
		const head = ((far + length) / 2 + PACE * this.shared.uTime.value) % (far + length);
		men.forEach(([back, side, kind, look], k) => {
			const s = head - back;
			const gone = s < 0 || s > far;
			const [x, y, e, n] = spot(Math.min(far, Math.max(0, s)));
			const [i, t] = [Math.floor(Math.max(0, s) / STEP), (Math.max(0, s) / STEP) % 1];
			nearest = Math.min(nearest, Math.hypot(x - camera.x, y - camera.y));
			const ground = this.heights[i] * (1 - t) + (this.heights[i + 1] ?? this.heights[i]) * t;
			rows.set(
				[
					...[(x - road[0]) * metres - n * side, (y - road[1]) * metres + e * side, e, n],
					...[ground, 0, kind, look],
					...[s, gone ? -2 : -1, 0, 0]
				],
				k * LIFE_STRIDE
			);
		});
		// Where a pixel is 0.9 m life.ts shows no one.
		this.group.visible = nearest * metres < (0.9 / this.shared.uMpp.value) * camera.distance;
		this.life!.buffer.needsUpdate = true;
		this.life!.uniforms.uCorner.value = [
			(road[0] - camera.x) * metres,
			(road[1] - camera.y) * metres
		];
		const { width, height } = this.world.map;
		this.life!.uniforms.uOrigin.value = [road[0] / width, road[1] / height];
	}

	destroy(): void {
		this.life?.destroy();
	}
}
