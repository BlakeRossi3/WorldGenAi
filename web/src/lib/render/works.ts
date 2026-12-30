import { Group } from 'three';
import type { DisasterInfo, WorldDocument } from '#lib/data/contract.ts';
import type { History, Moment } from '#lib/data/history.ts';
import { loadSpot } from '#lib/data/world.ts';
import { houseMeshes, type Houses } from './buildings.ts';
import type { Camera } from './camera.ts';
import { hash } from './cells.ts';
import { lifeMeshes, type Life, WORKER } from './life.ts';
import { snowline } from './prepare.ts';
import { ROCK_STRIDE, rockMeshes, type Rocks } from './rocks.ts';
import { swing } from './seasons.ts';
import type { Shared } from './space.ts';
import { dryLimit } from './vegetation.ts';

/*
 * The great works of a history that stand out in the country (TIME-020, D-075): stone rings, burial mounds, temples, forts, lights for ships and libraries.
 * They are drawn as buildings are (buildings.ts), but hang on the history, not on the tiles. The engine finds a spot for
 * each when it is first needed.
 */

/** What a work is, by the contract's numbers. */
export const [STONES, MOUND, TEMPLE, CANAL, ROAD, HARBOUR, LIBRARY, FORT] = [
	0, 1, 2, 4, 5, 6, 7, 8
];
/** What isn't among them: a battlefield in the year of its battle (battle.ts), and the camp of an army before a city. */
export const [FIELD, CAMP] = [100, 101];
/** A cave, and one where wanderers live now. */
export const [CAVE, LAIR] = [102, 103];
/** The dead a battle takes to be shown, and to have a mound raised over them. */
const [FOUGHT, GREAT] = [100, 1000];
/** Years a fort is manned; and those one of wood and earth can still be seen after that. */
export const [MANNED, ROTS] = [300, 100];
/** From this close they are drawn, metres a pixel; how many at most, and how many the woods make room for. */
const [SEEN, MOST, CLEARED] = [9, 6, 4];
/** From this close the engine is asked for their spots, so forts have their sign on the map where they stand. */
const ASKED = 120;

/** Where a camp's stone throwers stand, metres towards the city, and how far from each other. */
export const [THROWERS, THROWN] = [48, 34];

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

const [COTTAGE, HOUSE, HALL, WALL, TOWER, KEEP, SLAB, ROCK, TURF, TENT, FIRE, ARM, MOUTH] = [
	0, 1, 2, 4, 5, 6, 8, 12, 14, 21, 23, 24, 37
];
/** Where the fire before a cave burns, metres out from its mouth and to the side. */
const HEARTH = [7, 1];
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
	} else if (what === HARBOUR) {
		// A light for ships: three storeys, each slighter than the one below, and a fire on top.
		put([0, 0, 0], 0, [24, 24, 1.6], SLAB, STONE);
		for (const [side, high] of [
			[11, 15],
			[7.5, 25],
			[4.6, 32]
		])
			put([0, 0, 0], 0, [side, side, high], TOWER, STONE, FLAT);
		put([0, 0, 32], 0.05, [2.4, 2.4, 1], FIRE);
	} else if (what === LIBRARY) {
		// Halls around a court, and pillars along its open side.
		steps(1, 40, 1);
		put([0, -13, 1], 0, [30, 9, 8], HALL, STONE);
		for (const s of [-1, 1])
			put(
				[13, 4, 1].map((v, k) => (k ? v : s * v)) as [number, number, number],
				0.25,
				[22, 7, 5],
				HOUSE,
				STONE
			);
		for (let k = 0; k < 7; k++) put([2.6 * (k - 3), 15, 1], 0, [0.9, 0.9, 5], SLAB, STONE);
		put([0, 15, 6], 0, [18, 1.6, 0.8], SLAB, STONE);
	} else if (what === FIELD) return parts;
	else if (what === CAVE || what === LAIR) {
		// A crag that opens to the east; what fell from it lies before it.
		put([-8, 0, 0], 0, [26, 31, 9.5], MOUTH);
		for (let k = 0; k < 9; k++) {
			const wide = 0.5 + 2.2 * random(k + 30) ** 3;
			const [x, y] = [4 + 9 * random(k + 10), 24 * (random(k + 20) - 0.5)];
			if (Math.hypot(x - HEARTH[0], y - HEARTH[1]) > 4)
				put([x, y, 0], random(k), [wide, 0.8 * wide, 0.6 * wide], ROCK);
		}
		if (what === LAIR) {
			put([HEARTH[0], HEARTH[1], 0], random(7), [1.2, 1.2, 0.15], FIRE, LOG, THATCH);
			put([8, -8, 0], random(8), [4.4, 4, 0.12], TENT);
		}
	} else if (what === CAMP) {
		// Tents in rows behind a fence of stakes, and the leaders' larger ones; the city lies to the east.
		for (let k = 0; k < 42; k++) {
			const [row, place] = [Math.floor(k / 14), k % 14];
			const [x, y] = [-14 * row - 6 + 3 * random(k), 7.5 * (place - 6.5) + 3 * random(k + 50)];
			if (Math.hypot(x + 20, y) < 11 || random(k + 100) < 0.12) continue;
			if (random(k + 150) < 0.16) put([x, y, 0], 0, [1.1, 1.1, 0.12], FIRE);
			else put([x, y, 0], random(k + 200), [4.4, 4, 0.12], TENT);
		}
		for (const s of [-1, 0, 1]) put([-20 - 3 * s * s, 7 * s, 0], 0.25, [7.5, 5.5, 0.9], TENT);
		for (let k = 0; k < 13; k++)
			if (k % 5 !== 2) put([14, 8.6 * (k - 6), 0], 0.25, [8, 0.4, 1.9], WALL, LOG);
		// Stone throwers, and a tower on wheels.
		if (stoneAge) {
			for (const s of [-1, 0, 1]) {
				for (const [x, y] of [
					[-1.2, -1.1],
					[1.2, -1.1],
					[1.2, 1.1],
					[-1.2, 1.1]
				])
					put([THROWERS + x, THROWN * s + y, 0], 0, [0.45, 0.4, 6.8], WALL, LOG);
				put([THROWERS, THROWN * s, 0], 0, [11, 0.4, 0.4], ARM, LOG);
				put([THROWERS - 9, THROWN * s + 5, 0], random(s + 300), [2.4, 1.8, 0.9], ROCK);
			}
			// On a broad foot, and higher than the walls.
			for (const [side, high] of [
				[6.4, 1.5],
				[5, 8.5],
				[4, 12]
			])
				put([THROWERS + 12, THROWN / 2, 0], 0, [side, side, high], TOWER, LOG, FLAT);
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

/** What is left of a work whose stones were carried off: the lowest courses of its walls, and of the outermost of its steps. */
function footings(parts: Part[]): Part[] {
	return parts.flatMap((part) => {
		const [side, , high] = part.size;
		if (part.kind !== SLAB)
			return [{ ...part, up: 0, size: [side, part.size[1], Math.min(high, 2.2)] as Part['size'] }];
		if (part.up) return [];
		return [0, 0.25, 0.5, 0.75].map((turn) => {
			const [out, along] = [-Math.sin(2 * Math.PI * turn), Math.cos(2 * Math.PI * turn)];
			return {
				...part,
				x: 0.5 * side * out,
				y: 0.5 * side * along,
				turn,
				size: [side, 1, 1.6] as Part['size'],
				kind: WALL
			};
		});
	});
}

/** A work as it is in the year told: `ruin` 0 kept up, 1 fallen in. */
interface Standing {
	/** Where the engine has it, as loadSpot takes it. */
	spot: string;
	number: number;
	cell: number;
	what: number;
	reveres: number;
	stoneAge: boolean;
	ruin: number;
	/** Whether its stones have been carried off. */
	robbed?: boolean;
}

/** Whether an army lies before the town that `storm` will take. */
export const besieged = (history: History, storm: DisasterInfo, year: number) =>
	storm.blow === 5 &&
	year < storm.year &&
	year >= storm.year - history.doc.step &&
	year >= (history.siege(storm)?.from ?? Infinity);

/** Those of a history's works out in the country that can be seen in one of its years. */
export function standing(history: History, now: Moment): Standing[] {
	const { doc } = history;
	const plain = { reveres: 0, ruin: 0 };
	const battles = doc.wars.flatMap(({ battle: [year, cell, dead] }, number) => {
		const [fought, old] = [dead > FOUGHT && year <= now.year, now.year >= year + doc.step];
		if (!fought || (old && dead <= GREAT)) return [];
		const what = old ? MOUND : FIELD;
		return [{ ...plain, spot: `battles/${number}`, number, cell, what, stoneAge: false }];
	});
	const camps = doc.disasters.flatMap((d, number) => {
		if (!besieged(history, d, now.year)) return [];
		const stoneAge = now.craft[d.cell] >= 3; // they can throw them
		return [{ ...plain, spot: `camps/${number}`, number, cell: d.cell, what: CAMP, stoneAge }];
	});
	const works = doc.monuments.flatMap(
		({ what, year, cell, realm, ruler, robbed: when }, number) => {
			if (year > now.year || ![STONES, MOUND, TEMPLE, HARBOUR, LIBRARY, FORT].includes(what))
				return [];
			const stoneAge = now.craft[cell] >= 4;
			const left =
				what === FORT ? now.year - year >= MANNED : what > MOUND && now.people[cell] < 50;
			if (what === FORT && now.year - year >= MANNED + (stoneAge ? Infinity : ROTS)) return [];
			const faith = doc.realms[realm].rulers[ruler].faith;
			const reveres = doc.faiths[faith]?.reveres ?? 6;
			const spot = `works/${number}`;
			const robbed = when > 0 && when <= now.year;
			return [
				{ spot, number, cell, what, reveres, stoneAge, robbed, ruin: Number(left || robbed) }
			];
		}
	);
	return [...battles, ...camps, ...works];
}

/** Those of the caves in cells `near` by where bands of wanderers live in some year, and the others; a band stays for some 20 years. */
export function caves(now: Moment, near: (cell: number) => boolean): Standing[] {
	return Array.from(now.people).flatMap((people, cell) => {
		if (!near(cell)) return [];
		const turn = (hash(cell, 0, 95) >>> 0) / 2 ** 32 + Math.floor(now.year / 20) * 0.618;
		const lived = now.craft[cell] < 0.9 && turn % 1 < Math.min(0.85, people / 60);
		const what = lived ? LAIR : CAVE;
		const plain = { reveres: 0, stoneAge: false, ruin: 0 };
		return [{ ...plain, spot: `caves/${cell}`, number: cell, cell, what }];
	});
}

/** The way a work faces, turns from east to south: an army's camp towards its city, a cave out of its cliff, the others anywhere. */
export function turnOf([x, y, , , , east, south]: number[], number: number): number {
	return east === undefined
		? (0.618 * number) % 1
		: (Math.atan2(south - y, east - x) / (2 * Math.PI) + 1) % 1;
}

export class Works {
	readonly group = new Group();
	/** Where the engine has found each to stand, by spot: x, y, walls, warmth, rain; empty if it stands in town. */
	readonly sites = new Map<string, number[]>();
	private asking = false;
	private works: Standing[] = [];
	private now?: Moment;
	private houses?: Houses;
	private rocks?: Rocks;
	/** Those who sit by the fires before the caves. */
	private folk?: Life;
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
		this.now = now;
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
		const beside = (cell: number) =>
			away(mesh.sites[2 * cell], mesh.sites[2 * cell + 1]) < reach + 10;
		const near = [
			...this.works.filter(({ cell }) => beside(cell)),
			...(this.group.visible && this.now ? caves(this.now, beside) : [])
		];
		// One at a time: the ground comes first.
		const next = near
			.filter(({ spot, what }) => !this.sites.has(spot) && (what === FORT || camera.mpp < 4 * SEEN))
			.map(({ spot, cell }) => ({
				spot,
				far: away(mesh.sites[2 * cell], mesh.sites[2 * cell + 1])
			}))
			.sort((a, b) => a.far - b.far)[0];
		if (next && !this.asking) {
			this.asking = true;
			void loadSpot(this.world.seed, next.spot).then((site) => {
				this.sites.set(next.spot, site);
				this.asking = false;
			});
		}
		if (!this.group.visible) return;
		const seen = near
			.flatMap((work) => {
				const site = this.sites.get(work.spot);
				return site?.length && away(site[0], site[1]) < reach ? [{ ...work, site }] : [];
			})
			.sort((a, b) => away(a.site[0], a.site[1]) - away(b.site[0], b.site[1]))
			.slice(0, MOST);
		seen.slice(0, CLEARED).forEach(({ site: [x, y], ruin, what }, k) => {
			// Woods close in on what no one keeps.
			const clear = what >= CAVE ? 22 : what >= FIELD ? 90 : what === FORT && !ruin ? 75 : 45;
			room.splice(3 * k, 3, (x - camera.x) * metres, (y - camera.y) * metres, clear);
		});
		const key = seen
			.map(({ spot, what, site: [x, y], ruin, robbed, stoneAge }) =>
				[spot, what, ruin, robbed, stoneAge, Math.round(5 * this.heightAt(x, y))].join()
			)
			.sort()
			.join(';');
		if (key !== this.shown) {
			this.shown = key;
			this.destroy();
			this.group.clear();
			this.houses = this.rocks = this.folk = undefined;
			if (seen.length) {
				this.anchor = seen[0].site;
				const parts = seen.flatMap((work) => this.raise(work, metres));
				const stones = parts.filter((part) => part.length === ROCK_STRIDE);
				const built = parts.filter((part) => part.length > ROCK_STRIDE);
				this.houses = houseMeshes(this.shared, Float32Array.from(built.flat()));
				this.rocks = rockMeshes(this.shared, stones);
				this.group.add(this.houses.group, this.rocks.group);
				const folk = seen.flatMap((work) => (work.what === LAIR ? this.gather(work, metres) : []));
				if (folk.length) {
					this.folk = lifeMeshes(this.shared, Float32Array.from(folk));
					this.group.add(this.folk.group);
				}
			}
		}
		for (const shown of [this.houses, this.rocks, this.folk])
			if (shown)
				shown.uniforms.uCorner.value = [
					(this.anchor[0] - camera.x) * metres,
					(this.anchor[1] - camera.y) * metres
				];
		if (this.folk)
			this.folk.uniforms.uOrigin.value = [
				this.anchor[0] / this.world.map.width,
				this.anchor[1] / this.world.map.height
			];
	}

	/** A band around the fire before their cave, as populate gives those of a tile. */
	private gather({ number, site }: Standing & { site: number[] }, metres: number): number[] {
		const turned = 2 * Math.PI * turnOf(site, number);
		const [e, s] = [Math.cos(turned), Math.sin(turned)];
		const luck = (k: number) => (hash(k, number, 96) >>> 0) / 2 ** 32;
		return Array.from({ length: 7 + Math.floor(6 * luck(0)) }, (_, k) => {
			const [turn, far] = [k * 2.4 + luck(k + 20), 1.9 + 2.6 * luck(k + 40)];
			const [out, side] = [HEARTH[0] + far * Math.cos(turn), HEARTH[1] + far * Math.sin(turn)];
			const [east, south] = [e * out - s * side, s * out + e * side];
			const [x, y] = [site[0] + east / metres, site[1] + south / metres];
			const ground = this.heightAt(x, y);
			const spot = [(x - this.anchor[0]) * metres, (y - this.anchor[1]) * metres];
			const to = [-Math.cos(turn + turned), -Math.sin(turn + turned)];
			return [...spot, ...to, ground, ground, WORKER, luck(k + 60), 0, -1, 1, 1];
		}).flat();
	}

	/** The buildings of a work, as raise gives those of a tile, and its rocks (rocks.ts). */
	private raise(
		{ what, reveres, stoneAge, ruin, robbed, number, site }: Standing & { site: number[] },
		metres: number
	): number[][] {
		const [x, y, walls, celsius, rain] = site;
		const line = snowline(this.world.map, y);
		const turned = turnOf(site, number);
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
				const r = (!k ? 0 : what === TEMPLE || what === LIBRARY ? 24 : 0) / metres;
				return this.heightAt(x + a * r, y + b * r);
			})
		);
		const parts = layout(what, walls, stoneAge, reveres, number);
		const left = robbed ? footings(parts) : parts;
		return left.map((part, k) => {
			const [east, south] = [e * part.x - s * part.y, s * part.x + e * part.y];
			const foot =
				part.up || part.size[0] > 25
					? level + part.up / this.shared.uLift.value
					: this.heightAt(x + east / metres, y + south / metres);
			const spot = [
				...[(x - this.anchor[0]) * metres + east, (y - this.anchor[1]) * metres + south],
				...way(part.turn),
				...part.size
			];
			const look = (0.37 * k + turned) % 1;
			if (part.kind === ROCK || part.kind === MOUTH)
				return [...spot, Number(part.kind === MOUTH), look, foot, 0, dry, Number(what === LAIR)];
			return [
				...spot,
				...[part.kind, look, foot, 0, 0, 1, 1],
				...[celsius, swing(line, rain), part.walls, part.roof, 0, dry],
				...[256, [SLAB, ROCK, TURF, MOUTH].includes(part.kind) ? 0 : ruin]
			];
		});
	}

	destroy(): void {
		this.houses?.destroy();
		this.rocks?.destroy();
		this.folk?.destroy();
	}
}
