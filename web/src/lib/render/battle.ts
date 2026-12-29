import { Color, Group } from 'three';
import type { WorldDocument } from '#lib/data/contract.ts';
import type { History, Moment } from '#lib/data/history.ts';
import type { Camera } from './camera.ts';
import { hash } from './cells.ts';
import { LIFE_STRIDE, lifeMeshes, RIDER, SOLDIER, WORKER, type Life } from './life.ts';
import { REALMS } from './palette.ts';
import type { Shared } from './space.ts';
import { CAMP, FIELD, standing, THROWERS, THROWN, turnOf } from './works.ts';

/*
 * Battles and sieges (TIME-030, D-081). In the year of a war's deadliest battle two lines of men stand on its field (works.ts), march
 * at each other and fight until one breaks and runs; the dead stay. Before a city is stormed an army camps outside it.
 */

/** Metres a pixel from which they are drawn. */
const SEEN = 1.2;
/** The share that falls of those who lose, and of those who win (SIMULATION.md); and of both sides together, so many are drawn at least and at most. */
const [LOSE, WIN] = [0.2, 0.05];
const [FEWEST, MOST] = [50, 400];
/** Men stand so many deep, metres apart in their rank, and from rank to rank. */
const [DEEP, APART, BEHIND] = [5, 0.95, 1.2];
/** Seconds they stand, metres from the middle, before they march, how near they get, how fast they walk, how long they fight, how fast they run. */
const [STAND, START, NEAR, PACE, FIGHT, RUN] = [10, 42, 0.8, 1.2, 75, 3.4];
const CLASH = STAND + (START - NEAR) / PACE;

/** One man of a line. */
export interface Fighter {
	/** Metres along the line from its middle, and behind the first rank. */
	along: number;
	behind: number;
	kind: number;
	/** From 0.9 up: they carry the banner. */
	look: number;
	/** The second he falls, Infinity if never; and those of the men before him, whose place he takes. */
	falls: number;
	ahead: number[];
}

/** A line of so many; the riders, where they have horses, on its wings. */
export function line(men: number, craft: number, loses: boolean): Fighter[] {
	const luck = (k: number) => (hash(k, men, loses ? 92 : 93) >>> 0) / 2 ** 32;
	const riders = craft > 2.4 ? 4 * Math.ceil(men * 0.03) : 0;
	const files = Math.ceil((men - riders) / DEEP);
	const out: Fighter[] = [];
	for (let k = 0; k < men; k++) {
		const rides = k >= men - riders;
		const [rank, file] = rides
			? [(k >> 1) % 2, (k - men + riders) >> 2]
			: [Math.floor(k / files), k % files];
		// Those in front fall first.
		const falls = luck(k) < (loses ? LOSE : WIN) * (1.7 - (1.4 * rank) / (DEEP - 1));
		out.push({
			along: rides
				? (k % 2 ? 1 : -1) * ((files * APART) / 2 + 4 + 2.2 * file)
				: (file - (files - 1) / 2) * APART + 0.25 * (luck(k + 1000) - 0.5),
			behind: rank * (rides ? 3.4 : BEHIND) + 0.4 * luck(k + 2000),
			kind: rides ? RIDER : SOLDIER,
			look: !rides && rank === 1 && file % 20 === 10 ? 0.95 : 0.9 * luck(k + 3000),
			falls: falls ? CLASH + FIGHT * luck(k + 4000) : Infinity,
			ahead: rides ? [] : out.filter((_, m) => m % files === file).map((man) => man.falls)
		});
	}
	return out;
}

/** Where one of them is `t` seconds after the lines drew up: metres behind the middle of the field, metres walked, how far he has fallen (0 to 1), whether he fights, whether he runs away. */
export function stance({ behind, look, falls, ahead }: Fighter, loses: boolean, t: number) {
	const now = Math.min(t, falls);
	const apart = Math.max(NEAR, START - PACE * Math.max(0, now - STAND));
	const step = ahead.reduce((sum, fell) => sum + Math.min(1, Math.max(0, (now - fell) / 1.5)), 0);
	const front = Math.max(0.4 * look, behind - step * BEHIND);
	const since = Math.max(0, now - CLASH - FIGHT - 2 * look);
	// The victors run after them a little way.
	const gone = loses ? RUN * since : -Math.min(6 + 12 * look, 0.5 * RUN * since);
	return {
		back: apart + front + gone,
		walked: START - apart - front + Math.abs(gone),
		fallen: Math.min(1, Math.max(0, (t - falls) / 0.8)),
		fights: now >= CLASH && since === 0 && front < 1.7 && t < falls,
		runs: loses && since > 0
	};
}

/** Those of an army before a city, metres from the middle of its camp towards the city and to the side: ranks before the stakes, and the crews of the stone throwers; what they are, and a look. */
export function besiegers(men: number, throwers: boolean): [number, number, number, number][] {
	const luck = (k: number) => (hash(k, men, 94) >>> 0) / 2 ** 32;
	const files = Math.ceil(men / 3);
	const ranks = Array.from({ length: men }, (_, k): [number, number, number, number] => {
		const [rank, file] = [Math.floor(k / files), k % files];
		const look = rank === 0 && file % 20 === 10 ? 0.95 : 0.9 * luck(k);
		return [26 - 1.6 * rank, 1.1 * (file - files / 2) + 0.4 * luck(k + 500), SOLDIER, look];
	});
	const crews = Array.from(
		{ length: throwers ? 15 : 0 },
		(_, k): [number, number, number, number] => {
			const [engine, turn] = [Math.floor(k / 5) - 1, k % 5];
			const y = THROWN * engine + (turn % 2 ? 2.4 : -2.4);
			return [THROWERS - 1 - 2.2 * turn, y, WORKER, luck(k + 900)];
		}
	);
	return [...ranks, ...crews];
}

/** What there is to see at a spot: a battle, or a siege. */
interface Scene {
	spot: string;
	number: number;
	siege: boolean;
	/** The colours of those who win and of those who lose. */
	colours: [number, number];
	men: number;
	craft: number;
}

export class Battles {
	readonly group = new Group();
	private scenes: Scene[] = [];
	private shown?: Scene;
	private lives: Life[] = [];
	private lines: Fighter[][] = [];
	private began = 0;
	private camp: [number, number, number, number][] = [];

	/** `sites`: where the engine has found the fields and camps to be (Works). */
	constructor(
		private readonly world: WorldDocument,
		private readonly shared: Shared,
		private readonly sites: Map<string, number[]>,
		private readonly heightAt: (x: number, y: number) => number
	) {}

	tell(history: History, now: Moment): void {
		const { wars, disasters } = history.doc;
		const colour = (realm: number) => REALMS[history.hues[realm]];
		this.scenes = standing(history, now)
			.filter(({ what }) => what === FIELD || what === CAMP)
			.map(({ spot, number, what, cell }) => {
				const siege = what === CAMP;
				const { won, lost } = siege ? history.siege(disasters[number])! : { won: -1, lost: -1 };
				const [victor, loser] = siege ? [won, lost] : history.victor(wars[number]);
				const dead = siege ? MOST : wars[number].battle[2] / (LOSE + WIN);
				return {
					...{ spot, number, siege, colours: [colour(victor), colour(loser)] },
					men: Math.round(Math.min(MOST, Math.max(FEWEST, dead))),
					craft: now.craft[cell]
				};
			});
	}

	update(camera: Camera): void {
		this.group.visible = false;
		if (camera.mpp > SEEN) return;
		const reach = 0.5 + (1.5 * camera.distance) / camera.metresPerUnit;
		const near = this.scenes
			.flatMap((scene) => {
				const site = this.sites.get(scene.spot);
				const far = site?.length ? Math.hypot(site[0] - camera.x, site[1] - camera.y) : Infinity;
				return far < reach ? [{ scene, site: site!, far }] : [];
			})
			.sort((a, b) => a.far - b.far)[0];
		if (!near) return;
		if (near.scene.spot !== this.shown?.spot) this.raise(near.scene);
		this.group.visible = true;
		this.place(near.site, camera);
	}

	/** Draws up those of a scene. */
	private raise(scene: Scene): void {
		this.shown = scene;
		this.clear();
		this.began = this.shared.uTime.value;
		const { siege, men, craft } = scene;
		this.camp = siege ? besiegers(men / 2, craft >= 3) : [];
		this.lines = siege ? [] : [false, true].map((loses) => line(men, craft, loses));
		const sizes = siege ? [this.camp.length] : this.lines.map((all) => all.length);
		this.lives = sizes.map((n, k) => {
			const life = lifeMeshes(this.shared, new Float32Array(n * LIFE_STRIDE));
			life.uniforms.uBanner.value = new Color().setHex(scene.colours[k], '').toArray();
			this.group.add(life.group);
			return life;
		});
	}

	/** Puts everyone where they are now. */
	private place(site: number[], camera: Camera): void {
		const metres = camera.metresPerUnit;
		const [x, y] = site;
		const turn = 2 * Math.PI * turnOf(site, this.shown!.number);
		const [e, s] = [Math.cos(turn), Math.sin(turn)];
		const { width, height } = this.world.map;
		/** One of them, so far along the way the scene faces and to its side, facing it (1) or away from it (-1). */
		const row = (on: number, side: number, faces: number, kind: number, look: number) => {
			const [east, south] = [on * e - side * s, on * s + side * e];
			const ground = this.heightAt(x + east / metres, y + south / metres);
			return [east, south, faces * e, faces * s, ground, 0, kind, look];
		};
		const t = this.shared.uTime.value - this.began;
		this.lives.forEach(({ buffer, uniforms }, k) => {
			const rows = buffer.array as Float32Array;
			this.camp.forEach(([on, side, kind, look], i) =>
				rows.set([...row(on, side, 1, kind, look), 0, -1, 1, 1], i * LIFE_STRIDE)
			);
			this.lines[k]?.forEach((man, i) => {
				const { back, walked, fallen, fights, runs } = stance(man, k === 1, t);
				const way = k ? 1 : -1;
				const state = back > 220 ? -2 : fallen ? -1.2 - 0.2 * fallen : fights ? -1.1 : -1;
				rows.set(
					[
						...row(way * back, way * man.along, runs ? way : -way, man.kind, man.look),
						...[walked, state, 1, 1]
					],
					i * LIFE_STRIDE
				);
			});
			buffer.needsUpdate = true;
			uniforms.uCorner.value = [(x - camera.x) * metres, (y - camera.y) * metres];
			uniforms.uOrigin.value = [x / width, y / height];
		});
	}

	private clear(): void {
		this.lives.forEach((life) => life.destroy());
		this.group.clear();
	}

	destroy(): void {
		this.clear();
	}
}
