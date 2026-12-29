import { Group } from 'three';
import type { WorldDocument } from '#lib/data/contract.ts';
import type { History, Moment } from '#lib/data/history.ts';
import { loadWork } from '#lib/data/world.ts';
import { houseMeshes, type Houses } from './buildings.ts';
import type { Camera } from './camera.ts';
import { snowline } from './prepare.ts';
import { swing } from './seasons.ts';
import type { Shared } from './space.ts';
import { dryLimit } from './vegetation.ts';

/*
 * The great works of a history that stand out in the country (TIME-020, D-075): stone rings, burial mounds, temples and forts.
 * They are drawn as buildings are (buildings.ts), but hang on the history, not on the tiles. The engine finds a spot for
 * each when it is first needed.
 */

/** What a work is, by the contract's numbers. */
export const [STONES, MOUND, TEMPLE, FORT] = [0, 1, 2, 8];
/** Years a fort is manned; and those one of wood and earth can still be seen after that. */
export const [MANNED, ROTS] = [300, 100];
/** From this close they are drawn, metres a pixel; how many at most, and how many the woods make room for. */
const [SEEN, MOST, CLEARED] = [9, 6, 4];
/** From this close the engine is asked for their spots, so forts have their sign on the map where they stand. */
const ASKED = 120;

/** One building of a work: metres east and south of its middle before the work is turned, how high its foot stands above the ground, and as raise's output has it. */
export interface Part {
	x: number;
	y: number;
	up: number;
	/** The way its longer side runs, turns. */
	turn: number;
	size: [length: number, breadth: number, height: number];
	kind: number;
	walls: number;
	roof: number;
}

const [COTTAGE, HOUSE, HALL, WALL, TOWER, KEEP, SLAB, ROCK, TURF, FIRE] = [
	0, 1, 2, 4, 5, 6, 8, 12, 14, 23
];
const [LOG, STONE] = [1, 2];
const [THATCH, FLAT] = [0, 5];

/** Lays out a work of this kind; `made`: what there is to build of; `reveres`: what the faith of a temple does; `number`: its own. */
export function layout(
	what: number,
	made: number,
	stoneAge: boolean,
	reveres: number,
	number: number
): Part[] {
	const parts: Part[] = [];
	const random = (k: number) => {
		const n = Math.sin(number * 12.9898 + k * 78.233) * 43758.5453;
		return n - Math.floor(n);
	};
	const put = (
		[x, y, up]: [number, number, number],
		turn: number,
		size: Part['size'],
		kind: number,
		walls = made,
		roof = made < 2 ? THATCH : made === 4 ? FLAT : 1
	) => parts.push({ x, y, up, turn, size, kind, walls, roof });
	const ring = (
		n: number,
		r: number,
		each: (x: number, y: number, turn: number, k: number) => void
	) => {
		for (let k = 0; k < n; k++) {
			const a = (2 * Math.PI * (k + 0.5)) / n;
			each(r * Math.cos(a), r * Math.sin(a), (k + 0.5) / n + 0.25, k);
		}
	};
	const hill = (x: number, y: number, wide: number, high: number) => {
		for (let k = 0; k < 16; k++) put([x, y, 0], k / 16, [wide, wide, high], TURF);
	};
	const steps = (n: number, wide: number, each: number) => {
		for (let k = 0; k < n; k++) {
			const side = wide * (1 - (0.75 * k) / n);
			put([0, 0, k * each], 0, [side, side, each], SLAB, STONE);
		}
	};
	if (what === STONES) {
		const n = 12 + Math.floor(8 * random(1));
		ring(n, 13 + 6 * random(2), (x, y, turn, k) => {
			if (random(k + 10) < 0.12) return; // fallen, and carried off
			put(
				[x, y, 0],
				turn + 0.02 * (random(k + 40) - 0.5),
				[1.9, 0.9, 2.4 + 1.4 * random(k + 70)],
				ROCK
			);
		});
		put([0, 0, 0], random(3), [3.2, 1.4, 0.5], ROCK);
	} else if (what === MOUND) {
		const wide = 20 + 12 * random(1);
		hill(0, 0, wide, 0.24 * wide);
		ring(14, 0.52 * wide, (x, y, turn, k) => {
			if (random(k + 10) < 0.7) put([x, y, 0], turn, [1.8, 1.1, 0.35], ROCK);
		});
		// Two uprights at the way in, and a stone set on top.
		for (const s of [-1, 1]) put([0.5 * wide, 1.3 * s, 0], 0, [1.6, 0.8, 2.1], ROCK);
		put([0, 0, 0.23 * wide], 0, [1, 0.7, 2.4], ROCK);
	} else if (what === TEMPLE) {
		if (reveres === 2 || reveres === 5 || reveres === 6) {
			// Nearer to the mountain, the sun or the sky.
			steps(5, 38, 3);
			put([0, 0, 15], 0, [6.5, 5, 3.6], HALL);
		} else if (reveres === 3) {
			steps(2, 26, 1.6);
			put([0, 0, 3.2], 0.05, [4.2, 4.2, 1], FIRE);
			ring(8, 8.4, (x, y, turn) => put([x, y, 1.6], turn, [1.1, 1.1, 5.5], SLAB, STONE));
		} else {
			steps(2, 34, 1);
			put([0, 0, 2], 0, [22, 10, 7], HALL);
			// The sea and the river have towers for a light; the forest and the dead a ring of posts or stones.
			if (reveres < 2) for (const s of [-1, 1]) put([13, 7.5 * s, 1], 0, [4.6, 4.6, 13], TOWER);
			else
				ring(22, 24, (x, y, turn) =>
					reveres === 4
						? put([x, y, 0], turn, [0.7, 0.7, 5], WALL, LOG)
						: put([x, y, 0], turn, [1.6, 0.8, 1.9], ROCK)
				);
		}
	} else if (stoneAge) {
		const half = 21;
		for (const [sx, sy] of [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1]
		])
			put([sx * half, sy * half, 0], 0, [8, 8, 12], TOWER);
		for (let k = 0; k < 4; k++) {
			const off = (k - 1.5) * 10;
			put([off, -half, 0], 0, [10.2, 2.2, 7.5], WALL);
			put([-half, off, 0], 0.25, [10.2, 2.2, 7.5], WALL);
			put([half, off, 0], 0.25, [10.2, 2.2, 7.5], WALL);
			// The gate, between two towers.
			if (k === 0 || k === 3) put([off, half, 0], 0, [10.2, 2.2, 7.5], WALL);
			if (k === 1 || k === 2) put([1.1 * off, half, 0], 0, [5.6, 6, 10], TOWER);
		}
		put([-5, -8, 0], 0, [14, 12, 18], KEEP);
		put([12, -2, 0], 0.25, [16, 7, 4.2], HOUSE);
		put([-13, 9, 0], 0.25, [11, 5.5, 2.8], COTTAGE);
	} else {
		// A palisade around a yard, and a tower on a hill of its own.
		ring(20, 26, (x, y, turn, k) => {
			if (k !== 19) put([x, y, 0], turn, [8.4, 0.5, 3.4], WALL, LOG);
		});
		hill(-10, 0, 24, 6);
		put([-10, 0, 5], 0, [6, 6, 6.5], TOWER, LOG, THATCH);
		put([11, -9, 0], 0.1, [15, 6.5, 3], COTTAGE, LOG, THATCH);
		put([10, 11, 0], -0.12, [8, 5.5, 2.4], COTTAGE, LOG, THATCH);
	}
	// Slabs are too slight to see from afar where they are fences (inYard): never last, so they stay.
	return parts.sort((a, b) => Number(b.kind === SLAB) - Number(a.kind === SLAB));
}

/** A work as it is in the year told: `ruin` 0 kept up, 1 fallen in. */
interface Standing {
	number: number;
	cell: number;
	what: number;
	reveres: number;
	stoneAge: boolean;
	ruin: number;
}

/** Those of a history's works out in the country that can be seen in one of its years. */
export function standing({ doc }: History, now: Moment): Standing[] {
	return doc.monuments.flatMap(({ what, year, cell, realm, ruler }, number) => {
		if (year > now.year || ![STONES, MOUND, TEMPLE, FORT].includes(what)) return [];
		const stoneAge = now.craft[cell] >= 4;
		const left =
			what === FORT ? now.year - year >= MANNED : what === TEMPLE && now.people[cell] < 50;
		if (what === FORT && now.year - year >= MANNED + (stoneAge ? Infinity : ROTS)) return [];
		const faith = doc.realms[realm].rulers[ruler].faith;
		const reveres = doc.faiths[faith]?.reveres ?? 6;
		return [{ number, cell, what, reveres, stoneAge, ruin: Number(left) }];
	});
}

export class Works {
	readonly group = new Group();
	/** Where the engine has found each to stand, by number: x, y, walls, warmth, rain; empty if it stands in town. */
	readonly sites = new Map<number, number[]>();
	private asking = false;
	private works: Standing[] = [];
	private houses?: Houses;
	private anchor = [0, 0];
	private shown = '';

	constructor(
		private readonly world: WorldDocument,
		private readonly shared: Shared,
		private readonly heightAt: (x: number, y: number) => number
	) {}

	/** Shows them as they were at one moment of `history`. */
	tell(history: History, now: Moment): void {
		this.works = standing(history, now);
	}

	/** Where a work stands: see `sites`. */
	async find(number: number): Promise<number[]> {
		const site = this.sites.get(number) ?? (await loadWork(this.world.seed, number));
		this.sites.set(number, site);
		return site;
	}

	/** Places those near the point looked at for a frame, asks the engine for spots it needs, and clears the woods from them (uWorks). */
	update(camera: Camera): void {
		const { mesh } = this.world;
		const metres = camera.metresPerUnit;
		const room = new Array<number>(3 * CLEARED).fill(0);
		this.shared.uWorks.value = room;
		this.group.visible = camera.mpp < SEEN;
		if (camera.mpp > ASKED) return;
		const reach = (1.5 * camera.distance) / metres + 1;
		const away = (x: number, y: number) => Math.hypot(x - camera.x, y - camera.y);
		const near = this.works.filter(
			({ cell }) => away(mesh.sites[2 * cell], mesh.sites[2 * cell + 1]) < reach + 7
		);
		// One at a time: the ground comes first.
		const next = near
			.filter(
				({ number, what }) => !this.sites.has(number) && (what === FORT || camera.mpp < 4 * SEEN)
			)
			.map(({ number, cell }) => ({
				number,
				far: away(mesh.sites[2 * cell], mesh.sites[2 * cell + 1])
			}))
			.sort((a, b) => a.far - b.far)[0];
		if (next && !this.asking) {
			this.asking = true;
			void this.find(next.number).then(() => (this.asking = false));
		}
		if (!this.group.visible) return;
		const seen = near
			.flatMap((work) => {
				const site = this.sites.get(work.number);
				return site?.length && away(site[0], site[1]) < reach ? [{ ...work, site }] : [];
			})
			.sort((a, b) => away(a.site[0], a.site[1]) - away(b.site[0], b.site[1]))
			.slice(0, MOST);
		seen.slice(0, CLEARED).forEach(({ site: [x, y], ruin, what }, k) => {
			// Woods close in on what no one keeps.
			const clear = what === FORT && !ruin ? 75 : 45;
			room.splice(3 * k, 3, (x - camera.x) * metres, (y - camera.y) * metres, clear);
		});
		const key = seen
			.map(({ number, site: [x, y], ruin, stoneAge }) =>
				[number, ruin, stoneAge, Math.round(5 * this.heightAt(x, y))].join()
			)
			.sort()
			.join(';');
		if (key !== this.shown) {
			this.shown = key;
			this.houses?.destroy();
			this.group.clear();
			this.houses = undefined;
			if (seen.length) {
				this.anchor = seen[0].site;
				const rows = seen.flatMap((work) => this.raise(work, metres));
				this.houses = houseMeshes(this.shared, Float32Array.from(rows));
				this.group.add(this.houses.group);
			}
		}
		if (this.houses)
			this.houses.uniforms.uCorner.value = [
				(this.anchor[0] - camera.x) * metres,
				(this.anchor[1] - camera.y) * metres
			];
	}

	/** The buildings of a work, as raise gives those of a tile. */
	private raise(
		{ what, reveres, stoneAge, ruin, number, site }: Standing & { site: number[] },
		metres: number
	): number[] {
		const [x, y, walls, celsius, rain] = site;
		const line = snowline(this.world.map, y);
		const turned = (0.618 * number) % 1;
		const way = (turn: number) => {
			const a = 2 * Math.PI * (turned + turn);
			return [Math.cos(a), Math.sin(a)];
		};
		const [e, s] = way(0);
		const dry = Math.min(Math.max(4 * (0.95 - rain / dryLimit(celsius)), 0), 1);
		// Platforms and what stands on them are level with the highest ground they cover.
		const level = Math.max(
			...[0, 0.12, 0.37, 0.62, 0.87].map((turn, k) => {
				const [a, b] = way(turn);
				const r = (k && what === TEMPLE ? 24 : 0) / metres;
				return this.heightAt(x + a * r, y + b * r);
			})
		);
		return layout(what, walls, stoneAge, reveres, number).flatMap((part, k) => {
			const [east, south] = [e * part.x - s * part.y, s * part.x + e * part.y];
			const foot =
				part.up || part.size[0] > 25
					? level + part.up / this.shared.uLift.value
					: this.heightAt(x + east / metres, y + south / metres);
			return [
				...[(x - this.anchor[0]) * metres + east, (y - this.anchor[1]) * metres + south],
				...way(part.turn),
				...part.size,
				...[part.kind, (0.37 * k + turned) % 1, foot, 0, 0, 1, 1],
				...[celsius, swing(line, rain), part.walls, part.roof, 0, dry],
				...[256, part.kind === ROCK || part.kind === TURF ? 0 : ruin]
			];
		});
	}

	destroy(): void {
		this.houses?.destroy();
	}
}
