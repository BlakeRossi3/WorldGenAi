import { Group } from 'three';
import type { DisasterInfo, WorldDocument } from '#lib/data/contract.ts';
import type { History, Moment } from '#lib/data/history.ts';
import { loadSpot } from '#lib/data/world.ts';
import { houseMeshes, type Houses } from './buildings.ts';
import type { Camera } from './camera.ts';
import { clamp, hash } from './cells.ts';
import { lifeMeshes, type Life, MASON, WORKER } from './life.ts';
import { snowline } from './prepare.ts';
import {
	CAMP,
	CAVE,
	FIELD,
	FIRE,
	footings,
	FORT,
	HARBOUR,
	HEARTH,
	LAIR,
	layout,
	LIBRARY,
	LOG,
	MOUND,
	MOUTH,
	ROCK,
	roomFor,
	SLAB,
	STONES,
	TEMPLE,
	TENT,
	TURF,
	WALL,
	type Part
} from './layouts.ts';
import { ROCK_STRIDE, rockMeshes, type Rocks } from './rocks.ts';
import { swing } from './seasons.ts';
import type { Shared } from './space.ts';
import { dryLimit } from './vegetation.ts';

/*
 * The great works of a history that stand out in the country (TIME-020, D-075): stone rings, burial mounds, temples, forts, lights for ships and libraries.
 * They are drawn as buildings are (buildings.ts), but hang on the history, not on the tiles. The engine finds a spot for
 * each when it is first needed.
 */

/** The dead a battle takes to have a mound raised over them. */
const GREAT = 1000;
/** Years a fort is manned, as many again for each greater form; and those one of wood and earth can still be seen after that. */
export const [MANNED, ROTS] = [300, 100];
/** From this close they are drawn, metres a pixel; how many at most, and how many the woods make room for. */
const [SEEN, MOST, CLEARED] = [9, 6, 4];
/** From this close the engine is asked for their spots, so forts have their sign on the map where they stand. */
const ASKED = 120;
/** How many spots the engine is asked for at once: the ground comes first, and each takes it a good while (D-103). */
const AT_ONCE = 2;

/** A work as it is in the year told: `ruin` 0 kept up, 1 fallen in. */
interface Standing {
	/** Where the engine has it, as loadSpot takes it. */
	spot: string;
	number: number;
	cell: number;
	what: number;
	reveres: number;
	/** Its form (layouts.ts), -1 before the first is done, and how much of the next one stands, 0 to 1. */
	form: number;
	rise: number;
	ruin: number;
	/** Whether its stones have been carried off. */
	robbed?: boolean;
}

/** Years it takes to build the first form of each kind of work, by the contract's numbers, and the greater ones of a temple or a fort. */
const FIRST = [8, 8, 25, 0, 0, 0, 15, 15, 8];
const TAKES = [40, 70, 120];

/** The form of a work whose forms were finished in these `years`, and how much of the next one stands. */
export function grown(years: number[], what: number, year: number) {
	const form = years.filter((done) => done <= year).length - 1;
	const next = years[form + 1];
	if (next === undefined) return { form, rise: 0 };
	return { form, rise: clamp(1 - (next - year) / (form < 0 ? FIRST[what] : TAKES[form])) };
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
	const plain = { reveres: 0, ruin: 0, form: 0, rise: 0 };
	const battles = doc.wars.flatMap(({ battle: [year, cell, dead] }, number) => {
		const [fought, old] = [dead > 0 && year <= now.year, now.year >= year + doc.step];
		if (!fought || (old && dead <= GREAT)) return [];
		const what = old ? MOUND : FIELD;
		return [{ ...plain, spot: `battles/${number}`, number, cell, what }];
	});
	const camps = doc.disasters.flatMap((d, number) => {
		if (!besieged(history, d, now.year)) return [];
		const form = Number(now.craft[d.cell] >= 3); // they can throw stones
		return [{ ...plain, spot: `camps/${number}`, number, cell: d.cell, what: CAMP, form }];
	});
	const works = doc.monuments.flatMap(
		({ what, year, cell, realm, ruler, robbed: when, raised }, number) => {
			if (![STONES, MOUND, TEMPLE, HARBOUR, LIBRARY, FORT].includes(what)) return [];
			const { form, rise } = grown([year, ...raised], what, now.year);
			if (form < 0 && !rise) return [];
			const idle = rise ? 0 : now.year - [year, ...raised][form];
			const left =
				what === FORT ? idle >= MANNED * (form + 1) : what > MOUND && now.people[cell] < 50;
			if (what === FORT && idle >= MANNED + (form ? Infinity : ROTS)) return [];
			const faith = doc.realms[realm].rulers[ruler].faith;
			const reveres = doc.faiths[faith]?.reveres ?? 6;
			const spot = `works/${number}`;
			const robbed = when > 0 && when <= now.year;
			return [
				{ spot, number, cell, what, reveres, form, rise, robbed, ruin: Number(left || robbed) }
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
		const plain = { reveres: 0, form: 0, rise: 0, ruin: 0 };
		return [{ ...plain, spot: `caves/${cell}`, number: cell, cell, what }];
	});
}

/** Whether a part stands on the level of its work, not on the ground beneath it. */
const high = (part: Part) => part.up !== 0 || part.size[0] > 25;

/** What stands of the parts a work's next form adds to the ones it has: the high ones rise together, course by course between scaffolds; the low ones are built one after the other. */
function building(stands: Part[], next: Part[], rise: number): Part[] {
	const has = new Set(stands.map((part) => JSON.stringify(part)));
	const fresh = next.filter((part) => !has.has(JSON.stringify(part)));
	const top = Math.max(...fresh.map((part) => part.up + part.size[2]));
	return fresh.flatMap((part, k) => {
		const { kind, up, size, x, y, turn } = part;
		const [long, broad, full] = size;
		const own = clamp((rise - (0.9 * k) / fresh.length) / 0.1);
		if (kind === ROCK || kind === FIRE || kind === TENT) return own < 1 ? [] : [part];
		const height = up + full < 10 ? own * full : Math.min(Math.max(rise * top - up, 0), full);
		if (height < 0.3) return [];
		if (height === full) return [part];
		const rising = { ...part, size: [long, broad, height] as Part['size'] };
		if (kind === SLAB || kind === TURF) return [rising];
		rising.open = true;
		if (height < 4 || long < 5) return [rising];
		// Poles along its longer sides, and planks near the top.
		const [e, s] = [Math.cos(2 * Math.PI * turn), Math.sin(2 * Math.PI * turn)];
		const n = Math.ceil(long / 7);
		const pole = { kind: WALL, walls: LOG, roof: 0, turn };
		const at = (along: number, side: number, up: number, size: Part['size']) => {
			const across = side * (0.5 * broad + 1.1);
			return { ...pole, x: x + e * along - s * across, y: y + s * along + e * across, up, size };
		};
		return [
			rising,
			...[-1, 1].flatMap((side) => [
				...Array.from({ length: n + 1 }, (_, k) =>
					at((k / n - 0.5) * long, side, up, [0.3, 0.3, height + 1.6])
				),
				at(0, side, up + height - 1, [long + 1, 1, 0.14])
			])
		];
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
	/** Spots the engine has been asked for and not answered yet. */
	private readonly asking = new Set<string>();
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

	/** Whether all near by are placed. */
	get settled(): boolean {
		return this.asking.size === 0;
	}

	/** Shows them as they were at one moment of `history`. */
	tell(history: History, now: Moment): void {
		this.works = standing(history, now);
		this.now = now;
	}

	/** Places those near the point looked at for a frame, asks the engine for spots it needs once the ground is `settled`, and clears the woods from them (uWorks). */
	update(camera: Camera, settled: boolean): void {
		const { mesh } = this.world;
		const metres = camera.metresPerUnit;
		const room = new Array<number>(3 * CLEARED).fill(0);
		this.shared.uWorks.value = room;
		this.group.visible = camera.mpp < SEEN;
		if (camera.mpp > ASKED) return;
		const reach = (1.5 * camera.distance) / metres + 1;
		const away = (x: number, y: number) => Math.hypot(x - camera.x, y - camera.y);
		const beside = (cell: number, strays: number) =>
			away(mesh.sites[2 * cell], mesh.sites[2 * cell + 1]) < reach + strays;
		const near = [
			...this.works.filter(({ cell }) => beside(cell, 10)),
			...(this.group.visible && this.now ? caves(this.now, (cell) => beside(cell, 7.5)) : [])
		];
		const far = (cell: number) => away(mesh.sites[2 * cell], mesh.sites[2 * cell + 1]);
		const missing = near.filter(
			({ spot, what }) =>
				settled &&
				!this.sites.has(spot) &&
				!this.asking.has(spot) &&
				(what === FORT || camera.mpp < 4 * SEEN)
		);
		// A few at a time: the ground comes first.
		for (const { spot } of missing
			.sort((a, b) => far(a.cell) - far(b.cell))
			.slice(0, AT_ONCE - this.asking.size)) {
			this.asking.add(spot);
			void loadSpot(this.world.seed, spot).then((site) => {
				this.sites.set(spot, site);
				this.asking.delete(spot);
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
		seen.slice(0, CLEARED).forEach(({ site: [x, y], ruin, what, form, rise, reveres }, k) => {
			// Woods close in on what no one keeps.
			const has = roomFor(what, Math.max(form, 0), reveres, ruin > 0);
			const needs = rise ? roomFor(what, form + 1, reveres, false) : has;
			const clear = has + (needs - has) * Math.min(1, 6 * rise);
			room.splice(3 * k, 3, (x - camera.x) * metres, (y - camera.y) * metres, clear);
		});
		const key = seen
			.map(({ spot, what, site: [x, y], ruin, robbed, form, rise }) =>
				[
					spot,
					what,
					ruin,
					robbed,
					form,
					Math.round(200 * rise),
					Math.round(5 * this.heightAt(x, y))
				].join()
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
				this.houses = houseMeshes(this.shared, Float32Array.from(built.flat()), 1);
				this.rocks = rockMeshes(this.shared, stones);
				this.group.add(this.houses.group, this.rocks.group);
				const folk = seen.flatMap((work) => (work.what === LAIR ? this.gather(work, metres) : []));
				// Masons before the walls that go up, on both sides.
				for (const [k, [x, y, e, s, long, broad, tall, , , foot]] of built
					.filter((part) => part[21] === -3)
					.entries())
					for (let n = Math.min(4, Math.ceil(long / 6)); n > 0; n--) {
						const luck = (hash(k, n, 97) >>> 0) / 2 ** 32;
						const [along, side] = [(long - 2) * (luck - 0.5), n % 2 ? 1 : -1];
						const off = side * (broad / 2 + 0.9);
						folk.push(x + along * e - off * s, y + along * s + off * e, side * s, -side * e);
						const up = foot + (n > 2 && tall > 4 ? (tall - 0.9) / this.shared.uLift.value : 0); // on the planks
						folk.push(up, up, MASON, (luck * 7) % 1, 0, -1, 1, 1);
					}
				if (folk.length) {
					this.folk = lifeMeshes(this.shared, Float32Array.from(folk));
					this.group.add(this.folk.group);
				}
			}
		}
		const corner = [(this.anchor[0] - camera.x) * metres, (this.anchor[1] - camera.y) * metres];
		this.houses?.lay(corner, () => 0);
		for (const shown of [this.rocks, this.folk]) if (shown) shown.uniforms.uCorner.value = corner;
		if (this.folk) {
			this.folk.gather();
			this.folk.uniforms.uOrigin.value = [
				this.anchor[0] / this.world.map.width,
				this.anchor[1] / this.world.map.height
			];
		}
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
		{ what, reveres, form, rise, ruin, robbed, number, site }: Standing & { site: number[] },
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
		const stands = form < 0 ? [] : layout(what, walls, form, reveres, number);
		const parts = robbed
			? footings(stands)
			: rise
				? [...stands, ...building(stands, layout(what, walls, form + 1, reveres, number), rise)]
				: stands;
		// Platforms and what stands on them are level with the highest ground they cover.
		const wide = Math.max(0, ...parts.filter(high).map((part) => 0.5 * part.size[0]));
		const ground = [0, 0.12, 0.25, 0.37, 0.5, 0.62, 0.75, 0.87, 1].map((turn, k) => {
			const [a, b] = way(turn);
			const r = k ? wide / metres : 0;
			return this.heightAt(x + a * r, y + b * r);
		});
		const level = Math.max(...ground);
		const below = (level - Math.min(...ground)) * this.shared.uLift.value; // so deep the lowest lie in the slope
		return parts.map((part, k) => {
			const [east, south] = [e * part.x - s * part.y, s * part.x + e * part.y];
			const deep = high(part) && part.up === 0 ? below : 0;
			const foot = high(part)
				? level + (part.up - deep) / this.shared.uLift.value
				: this.heightAt(x + east / metres, y + south / metres);
			const [long, broad, tall] = part.size;
			const spot = [
				...[(x - this.anchor[0]) * metres + east, (y - this.anchor[1]) * metres + south],
				...way(part.turn),
				...[long, broad, tall + deep]
			];
			const look = (0.37 * k + turned) % 1;
			if (part.kind === ROCK || part.kind === MOUTH)
				return [...spot, Number(part.kind === MOUTH), look, foot, 0, dry, Number(what === LAIR)];
			return [
				...spot,
				...[part.kind, look, foot, 0, 0, 1, 1],
				...[celsius, swing(line, rain), part.walls, part.roof, 0, dry],
				...[256, part.open ? -3 : [SLAB, ROCK, TURF, MOUTH].includes(part.kind) ? 0 : ruin]
			];
		});
	}

	destroy(): void {
		this.houses?.destroy();
		this.rocks?.destroy();
		this.folk?.destroy();
	}
}
