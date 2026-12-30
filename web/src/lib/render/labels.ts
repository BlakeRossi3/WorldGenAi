import { armsOf, HOLY, layers, SHIELD, SHIELDS, SIGNS, type Arms } from '#lib/data/arms.ts';
import type { WorldDocument } from '#lib/data/contract.ts';
import { seatOf, type History, type Moment } from '#lib/data/history.ts';
import type { Town } from '#lib/data/world.ts';
import type { Armies } from './army.ts';
import type { Camera } from './camera.ts';
import { mainland, neighbours } from './cells.ts';
import { atlas, REALMS } from './palette.ts';
import { FORT, MANNED } from './works.ts';

/**
 * The line a feature's name follows: a parabola u = k·(t² − t2) across the feature's principal axis (dx, dy), through
 * the centroid (cx, cy) of its points. t runs along the axis, left to right; u along the normal (−dy, dx). `length`
 * is the feature's extent along the axis.
 */
export interface Arc {
	cx: number;
	cy: number;
	dx: number;
	dy: number;
	k: number;
	t2: number;
	length: number;
}

/** Labels slope at most this much (radians), so they stay readable. */
const STEEPEST = Math.PI / 4.5;
const STEEPEST_RIVER = Math.PI / 2.6; // rivers' names keep to their course

/** Pixels kept free around each kind of name: few names, each easy to read. */
const APART = { area: 100, town: 50, river: 60, summit: 20 };

/** By kind of town (capital, city, town): the size of its name, and the metres a pixel may cover for it to show. */
const TOWNS = [
	{ size: 18, from: 8000 },
	{ size: 16, from: 800 },
	{ size: 14, from: 220 },
	{ size: 13, from: 90 }
];
/** Up to which place, by greatness, a town is of each of these kinds. */
const PLACES = [1, 18, 120, Infinity];

/** Realms are named from this many cells up, and only the greatest. */
const [REALM_CELLS, REALM_NAMES] = [40, 8];
/** Years a burnt city glows. */
const EMBERS = 8;
/** Years a battlefield keeps its name, and the dead a battle takes to be remembered. */
const [TOLD, GREAT] = [250, 1000];
/** Pilgrims a year a holy place takes to be marked. */
const WALKED = 2000;
/** People at `VILLAGERS` ages or beyond live in houses, not round campfires. */
const VILLAGERS = 2;

/** A river is named once this many pixels of its course are in view. */
const RIVER_IN_VIEW = 260;

/** Fits an arc to points [x0, y0, ...]: their principal axis and their bend along it. */
export function fitArc(points: ArrayLike<number>): Arc {
	const n = points.length / 2;
	let [cx, cy] = [0, 0];
	for (let i = 0; i < points.length; i += 2)
		[cx, cy] = [cx + points[i] / n, cy + points[i + 1] / n];
	let [xx, yy, xy] = [0, 0, 0];
	for (let i = 0; i < points.length; i += 2) {
		const [x, y] = [points[i] - cx, points[i + 1] - cy];
		[xx, yy, xy] = [xx + x * x, yy + y * y, xy + x * y];
	}
	const angle = 0.5 * Math.atan2(2 * xy, xx - yy); // in (−90°, 90°]
	const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
	const ts: number[] = [];
	const us: number[] = [];
	for (let i = 0; i < points.length; i += 2) {
		const [x, y] = [points[i] - cx, points[i + 1] - cy];
		ts.push(x * dx + y * dy);
		us.push(-x * dy + y * dx);
	}
	const t2 = ts.reduce((s, t) => s + t * t, 0) / n;
	let [num, den] = [0, 0];
	ts.forEach((t, i) => {
		num += (t * t - t2) * us[i];
		den += (t * t - t2) ** 2;
	});
	return { cx, cy, dx, dy, k: den ? num / den : 0, t2, length: Math.max(...ts) - Math.min(...ts) };
}

/** The point of an arc at t along its axis. */
function pointOn(arc: Arc, t: number): [number, number] {
	const u = arc.k * (t * t - arc.t2);
	return [arc.cx + arc.dx * t - arc.dy * u, arc.cy + arc.dy * t + arc.dx * u];
}

/**
 * An arc turned until it is easy to read on a map with north up, then shortened until its ends lie on a map of this size:
 * a name never runs out over the frame.
 */
export function within(arc: Arc, width: number, height: number): Arc {
	const slope = Math.atan2(arc.dy, arc.dx);
	const angle = Math.max(-STEEPEST, Math.min(STEEPEST, slope));
	const turned = { ...arc, dx: Math.cos(angle), dy: Math.sin(angle) };
	turned.length *= Math.cos(slope - angle);
	const inside = ([x, y]: [number, number]) =>
		Math.min(x, y, width - x, height - y) > 0.03 * height; // the letters have height, too
	while (
		turned.length > 1 &&
		!(inside(pointOn(turned, -turned.length / 2)) && inside(pointOn(turned, turned.length / 2)))
	)
		turned.length *= 0.95;
	return turned;
}

/**
 * Centres of glyphs `widths` wide set `gap` apart along an arc, centred on its middle, with the angle of the line at
 * each. The bend is eased so the whole label turns through at most 30° (Imhof: under 60°).
 */
export function alongArc(
	arc: Arc,
	widths: number[],
	gap: number
): { x: number; y: number; angle: number }[] {
	const total = widths.reduce((s, w) => s + w, 0) + gap * (widths.length - 1);
	const k = Math.sign(arc.k) * Math.min(Math.abs(arc.k), Math.tan(Math.PI / 12) / total);
	const at = (t: number) => pointOn({ ...arc, k }, t);
	// Walk the curve in small steps, so letters are spaced by length along it, not along the axis.
	const out: { x: number; y: number; angle: number }[] = [];
	const step = total / 400;
	let [t, walked] = [-total / 2, 0];
	let target = widths[0] / 2;
	let [px, py] = at(t);
	for (let i = 0; i < widths.length;) {
		const [x, y] = at(t + step);
		const d = Math.hypot(x - px, y - py);
		if (walked + d >= target) {
			const slope = 2 * k * t;
			out.push({ x, y, angle: Math.atan2(arc.dy + arc.dx * slope, arc.dx - arc.dy * slope) });
			target += widths[i] / 2 + gap + (widths[i + 1] ?? 0) / 2;
			i++;
			continue;
		}
		[t, walked, px, py] = [t + step, walked + d, x, y];
	}
	return out;
}

interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

const overlaps = (a: Box, b: Box) =>
	a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** How names are written: dark over parchment on land, slanting and pale over dark on water. */
interface Lettering {
	ink: number;
	halo: number;
	italic: boolean;
}
const land: Lettering = { ink: atlas.ink, halo: atlas.parchment, italic: false };
const summit: Lettering = { ...land, italic: true };
const water: Lettering = { ink: atlas.waterName, halo: atlas.waterDeep, italic: true };

/** A name written letter by letter along a line. */
class Name {
	readonly letters: string[];
	private widths: number[] = [];

	constructor(
		text: string,
		readonly size: number,
		readonly style: Lettering
	) {
		this.letters = [...text];
	}

	/** The letters' widths at `size`, measured when first needed: by then the font has loaded. */
	measured(pen: CanvasRenderingContext2D): number[] {
		if (!this.widths.length) {
			pen.font = font(this.size, this.style.italic);
			this.widths = this.letters.map((c) =>
				c === ' ' ? 0.3 * this.size : pen.measureText(c).width
			);
		}
		return this.widths;
	}
}

function lampPicture(): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 64;
	const pen = canvas.getContext('2d')!;
	const light = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
	for (const [at, alpha] of [
		[0, 1],
		[0.1, 0.75],
		[0.3, 0.25],
		[0.6, 0.07],
		[1, 0]
	])
		light.addColorStop(at, `rgb(255 ${200 - 60 * at} ${120 - 60 * at} / ${alpha})`);
	pen.fillStyle = light;
	pen.fillRect(0, 0, 64, 64);
	return canvas;
}

/** A river's strength halfway down its course. */
const halfway = (points: number[]) => points[3 * Math.floor(points.length / 6) + 2];

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);
const css = (c: number, alpha = 1) =>
	`rgb(${(c >> 16) & 255} ${(c >> 8) & 255} ${c & 255} / ${alpha})`;
/** A colour as an ink that reads on parchment. */
const darker = (c: number) =>
	[16, 8, 0].reduce((ink, s) => ink | (Math.round(((c >> s) & 255) * 0.45) << s), 0);
const font = (size: number, italic: boolean) => `${italic ? 'italic ' : ''}${size}px "EB Garamond"`;

/**
 * Names on the atlas, after Imhof: ranges and seas in spaced capitals along a gentle arc over them, lakes and rivers in
 * italics, a river's along the straightest stretch in view, summits and volcanoes in italics with their height. Drawn
 * over the ground on a canvas of their own, upright and at a constant size however the view tilts or turns; a name shows
 * only where it fits its feature and keeps well clear of every name of higher rank (ranges and waters by size,
 * then rivers, summits and volcanoes), so detail grows as you zoom in.
 */
export class MapLabels {
	readonly canvas = document.createElement('canvas');
	private readonly pen = this.canvas.getContext('2d')!;
	private readonly areas: { name: Name; arc: Arc }[];
	/** `points`: the course as flat [x, y, strength]. */
	private readonly rivers: { name: Name; points: number[] }[];
	private readonly metresPerUnit: number;
	/** Summits; a volcano's name keeps off its crater, `wide` metres from the middle to beyond the rim. */
	private points: { x: number; y: number; name: string; height: string; wide: number }[] = [];
	/** All towns there ever were, and those of the moment told, greatest first. */
	private everyTown: (Town & { cell: number })[] = [];
	private towns: Town[] = [];
	/** Where faiths began that many walk to, and the sign of each. */
	private shrines: { x: number; y: number; up: number; sign: string }[] = [];
	/** At the moment told: names of realms, and who lives where no realm rules, with the height of the ground there. */
	private realms: { name: Name; arc: Arc; arms?: Arms }[] = [];
	private camps: { x: number; y: number; up: number; people: number; fires: boolean }[] = [];
	private burning: { x: number; y: number; up: number }[] = [];
	private fields: { x: number; y: number; up: number; year: number; number: number }[] = [];
	private markets: { x: number; y: number; up: number }[] = [];
	private forts: { x: number; y: number; up: number; number: number }[] = [];
	private now?: Moment;
	private readonly near: number[][];
	/** The cells realms are ruled from. */
	private seats = new Set<number>();
	/** What the last drawing showed; the same view needs no new one. */
	private drawn = '';
	/** The light of a town seen from afar. */
	private readonly lamp = lampPicture();
	private night = 0;

	/** `summits` and `towns` as loadSummits and loadTowns give them; `sites`: where great works stand (Works); `armies`: those on the march. */
	constructor(
		private readonly world: WorldDocument,
		summits: Promise<number[][]>,
		towns: Promise<Town[]>,
		private readonly sites: Map<string, number[]>,
		private readonly armies: Armies
	) {
		const { mesh } = world;
		this.near = neighbours(mesh);
		this.metresPerUnit = world.map.kilometresPerUnit * 1000;
		const site = (cell: number) => [mesh.sites[cell * 2], mesh.sites[cell * 2 + 1]];
		this.canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none';
		const { width, height } = world.map;
		const arcOf = (cells: number[]) => within(fitArc(cells.flatMap(site)), width, height);
		this.areas = [
			...world.ranges.map(({ name, cells }) => ({
				name: new Name(
					name.toUpperCase(),
					cells.length >= 150 ? 17 : cells.length >= 40 ? 14 : 12,
					land
				),
				arc: arcOf(cells),
				size: cells.length
			})),
			...world.waters.map(({ name, size, cells }) => ({
				name:
					size >= 300
						? new Name(name.toUpperCase(), size >= 1000 ? 19 : 15, water)
						: new Name(name, size >= 40 ? 15 : 13, water),
				arc: arcOf(cells),
				size
			}))
		].sort((a, b) => b.size - a.size);
		this.rivers = world.rivers.flatMap(({ name, points }) =>
			name ? [{ name: new Name(name, halfway(points) >= 3 ? 15 : 13, water), points }] : []
		);
		void towns.then((all) => {
			// The country of a port's town may have its middle nearer to the sea's.
			const away = ({ x, y }: Town, c: number) =>
				mesh.water[c] ? Infinity : Math.hypot(mesh.sites[2 * c] - x, mesh.sites[2 * c + 1] - y);
			const nearest = (town: Town) => {
				let cell = 0;
				for (let c = 1; c < mesh.cellCount; c++) if (away(town, c) < away(town, cell)) cell = c;
				return cell;
			};
			this.everyTown = all.map((town) => ({ ...town, cell: nearest(town) }));
			this.towns = all;
			this.settle();
			this.drawn = '';
		});
		const names = [...world.ranges.map((r) => r.peakName), ...world.volcanoes.map((v) => v.name)];
		// Summits show once the engine has found them.
		void summits.then((all) => {
			const craters = all.slice(world.ranges.length);
			this.points = all.flatMap(([x, y, metres], i) => {
				const volcano = i >= world.ranges.length;
				// A volcano that is its range's highest peak goes by its own name.
				if (!volcano && craters.some((c) => Math.hypot(c[0] - x, c[1] - y) < 2)) return [];
				const height = `${(Math.round(metres / 10) * 10).toLocaleString('en-US')} m`;
				return [{ x, y, name: names[i], height, wide: volcano ? 500 : 0 }];
			});
			this.drawn = '';
		});
	}

	/** Shows the realms and peoples of one moment of `history` from now on, and only the towns already lived in. */
	tell(history: History, now: Moment): void {
		const { doc } = history;
		const { map, mesh } = this.world;
		const heightOf = (c: number) =>
			Math.max(0, mesh.elevation[c] - map.seaLevel) * map.metresPerElevation;
		const spot = (c: number) => ({
			x: mesh.sites[2 * c],
			y: mesh.sites[2 * c + 1],
			up: heightOf(c)
		});
		[this.now, this.drawn] = [now, ''];
		const lands = new Map<number, number[]>();
		this.camps = [];
		now.realm.forEach((realm, c) => {
			const [x, y] = [mesh.sites[2 * c], mesh.sites[2 * c + 1]];
			if (realm >= 0) {
				if (!lands.has(realm)) lands.set(realm, []);
				lands.get(realm)!.push(c);
			} else if (now.people[c] > 0)
				this.camps.push({
					x,
					y,
					up: heightOf(c),
					people: now.people[c],
					fires: now.craft[c] < VILLAGERS
				});
		});
		this.seats = new Set([...lands.keys()].map((realm) => seatOf(doc.realms[realm], now.year)));
		this.settle();
		this.burning = doc.disasters
			.filter(
				({ blow, year }) =>
					(blow === 5 || blow === 1) && year <= now.year && year > now.year - EMBERS
			)
			.map(({ cell }) => spot(cell));
		this.fields = doc.wars
			.map(({ battle }, number) => ({ battle, number }))
			.filter(
				({ battle: [year, , dead] }) => dead > GREAT && year <= now.year && year > now.year - TOLD
			)
			.sort((a, b) => b.battle[2] - a.battle[2])
			.map(({ battle: [year, cell], number }) => ({ ...spot(cell), year, number }));
		this.shrines = doc.faiths
			.filter((f) => f.founded <= now.year && history.pilgrims(f, now.year) > WALKED)
			.map(({ cell, reveres }) => ({ ...spot(cell), sign: HOLY[reveres] }));
		this.markets = doc.markets
			.filter(({ from, to }) => from <= now.year && (now.year < to || to === doc.years))
			.map(({ cell }) => spot(cell));
		this.forts = doc.monuments
			.map((work, number) => ({ ...work, number }))
			.filter(
				({ what, year, cell }) =>
					what === FORT && year <= now.year && year > now.year - MANNED && now.realm[cell] >= 0
			)
			.map(({ cell, number }) => ({ ...spot(cell), number }));
		this.realms = [...lands]
			.filter(([, cells]) => cells.length >= REALM_CELLS)
			.sort((a, b) => b[1].length - a[1].length)
			.slice(0, REALM_NAMES)
			.map(([realm, cells]) => ({
				name: new Name(doc.realms[realm].name.toUpperCase(), cells.length > 200 ? 20 : 15, {
					...land,
					ink: darker(REALMS[history.hues[realm]])
				}),
				// Over its largest stretch of land, not across the sea to its islands.
				arc: within(
					fitArc(
						mainland(cells, this.near).flatMap((c) => [mesh.sites[2 * c], mesh.sites[2 * c + 1]])
					),
					map.width,
					map.height
				),
				arms:
					now.craft[seatOf(doc.realms[realm], now.year)] >= SHIELDS
						? armsOf(doc, history.hues, realm, now.year)
						: undefined
			}));
	}

	/** Finds the towns of the moment told, the greatest first; a realm's seat counts for twice its size. */
	private settle(): void {
		const { now, seats } = this;
		if (!now) return;
		this.towns = this.everyTown
			.map((town) => {
				const { cell } = town;
				const people = now.craft[cell] < VILLAGERS || now.people[cell] < 300 ? 0 : now.people[cell];
				return { town, size: people * (seats.has(cell) ? 2 : 1) };
			})
			.filter(({ size }) => size > 0)
			.sort((a, b) => b.size - a.size)
			.map(({ town }, i) => ({ ...town, kind: PLACES.findIndex((most) => i < most) }));
	}

	resize(width: number, height: number, dpr: number): void {
		[this.canvas.width, this.canvas.height] = [width * dpr, height * dpr];
		[this.canvas.style.width, this.canvas.style.height] = [`${width}px`, `${height}px`];
		this.pen.setTransform(dpr, 0, 0, dpr, 0, 0);
		this.pen.lineJoin = 'round';
		this.pen.textAlign = 'center';
		this.drawn = '';
	}

	/** Lays out and draws the names `camera` sees at this hour (`night` 0 to 1), and at night the lights of far towns; `heightAt` gives the ground's height (metres) at a map point. */
	draw(camera: Camera, night: number, heightAt: (x: number, y: number) => number): void {
		const { x, y, mpp, pitch, bearing, ground } = camera;
		const view = [
			x * 1000,
			y * 1000,
			mpp * 100,
			pitch * 1000,
			bearing * 1000,
			ground / mpp,
			night * 40,
			this.sites.size,
			this.armies.known
		];
		const key = view.map(Math.round).join();
		if (key === this.drawn) return;
		this.drawn = key;
		this.night = night;
		this.pen.clearRect(0, 0, camera.width, camera.height);
		const placed: Box[] = [];
		// Claims the boxes if they lie `apart` or more from all those already claimed.
		const free = (apart: number, ...boxes: Box[]) =>
			!boxes.some(({ left, top, right, bottom }) => {
				const around = {
					left: left - apart,
					top: top - apart,
					right: right + apart,
					bottom: bottom + apart
				};
				return placed.some((b) => overlaps(b, around));
			}) && placed.push(...boxes) > 0;
		const project = (px: number, py: number, up = heightAt(px, py)) =>
			camera.project(px, py, up * camera.lift);

		this.pen.globalAlpha = Math.max(0, 2 * night - 1) * Math.min(1, Math.max(0, mpp / 40 - 1));
		if (this.pen.globalAlpha > 0)
			for (const { kind, x, y } of this.towns) {
				const at = project(x, y);
				if (!at || at[2] > 5) continue;
				const wide = Math.max([30, 22, 14, 10][kind], [2400, 1700, 900, 700][kind] / mpp / at[2]);
				this.pen.drawImage(this.lamp, at[0] - wide / 2, at[1] - wide / 2, wide, wide);
			}
		this.pen.globalAlpha = 1;

		// Writes a name along an arc if it is free: a box a letter, so a slanting name doesn't claim the whole rectangle
		// around it.
		const writeAlong = (name: Name, arc: Arc, widths: number[], gap: number, apart: number) => {
			const spots = alongArc(arc, widths, gap);
			const r = name.size * 0.6;
			const boxes = spots.map((s) => ({
				...{ left: s.x - r, top: s.y - r, right: s.x + r, bottom: s.y + r }
			}));
			if (!free(apart, ...boxes)) return false;
			name.letters.forEach((c, i) =>
				this.write(c, spots[i].x, spots[i].y, name.size, name.style, spots[i].angle)
			);
			return true;
		};

		// Who lives where no realm rules: glowing campfires, then villages.
		if (mpp > 60)
			for (const { x, y, up, people, fires } of this.camps) {
				const at = project(x, y, up);
				if (!at || at[2] > 5) continue;
				if (fires) {
					const wide = Math.max(7, (4000 + 200 * Math.sqrt(people)) / mpp / at[2]);
					this.pen.drawImage(this.lamp, at[0] - wide / 2, at[1] - wide / 2, wide, wide);
				} else {
					const wide = Math.max(1.5, Math.min(4, 1500 / mpp / at[2]));
					this.pen.fillStyle = css(atlas.ink, 0.8);
					this.pen.fillRect(at[0] - wide / 2, at[1] - wide / 2, wide, wide);
				}
			}

		// Wars, cities they have just burnt, and eruptions.
		if (mpp > 250) {
			for (const { from, to, arms } of this.armies.marches) {
				const [a, b] = [project(...from), project(...to)];
				if (a && b && Math.max(a[2], b[2]) < 5) this.arrow(a, b, arms.field);
			}
			for (const { x, y, up } of this.burning) {
				const at = project(x, y, up);
				if (at && at[2] < 5) this.pen.drawImage(this.lamp, at[0] - 17, at[1] - 17, 34, 34);
			}
		}

		const named: typeof this.realms = mpp > 60 ? [...this.realms, ...this.areas] : this.areas;
		for (const { name, arc: ground, arms } of named) {
			const arc = onScreen(ground, project);
			if (!arc) continue;
			// A name shows once its feature is wide enough for it, its letters spaced out to 70% of the feature.
			const widths = name.measured(this.pen);
			const used = sum(widths);
			if (used * 1.6 > arc.length) continue;
			const gap = Math.min(0.8 * name.size, (0.7 * arc.length - used) / (widths.length - 1));
			const written = writeAlong(name, arc, widths, gap, APART.area);
			if (written && arms) {
				// Its arms over the middle of its name.
				const [half, high] = [0.6 * name.size, 0.7 * name.size];
				const off = 0.7 * name.size + Math.abs(arc.dy) * half + arc.dx * high;
				const [x, y] = [arc.cx + arc.dy * off, arc.cy - arc.dx * off];
				if (free(0, { left: x - half, top: y - high, right: x + half, bottom: y + high }))
					this.shield(arms, x - half, y - high, high / 14);
			}
		}

		// Towns: beside a mark while they are too small to see, then under their streets.
		for (const { name, kind, x, y } of this.towns) {
			const { size, from } = TOWNS[kind];
			if (mpp > from || mpp < 1) break; // the rest are smaller; and close up, its streets need no name over them
			const at = project(x, y);
			if (!at || at[2] > 5) continue;
			const [sx, sy] = at;
			this.pen.font = font(size, false);
			const half = this.pen.measureText(name).width / 2 + 3;
			const small = mpp > 25;
			const spot = (small ? [half + 8, -half - 8] : [0]).find((off) => {
				const [cx, cy] = [sx + off, small ? sy : sy + 0.7 * size];
				const [left, right] = [Math.min(cx - half, sx - 5), Math.max(cx + half, sx + 5)];
				return free(APART.town, { left, top: cy - 0.7 * size, right, bottom: cy + 0.7 * size });
			});
			if (spot === undefined) continue;
			if (small) this.mark(sx, sy, kind);
			this.write(name, sx + spot, small ? sy : sy + 0.7 * size, size, land);
		}

		// Rivers: beside the water, wherever in view, clear of its edges and the title bar, the course runs straightest.
		const reach = ((camera.width + camera.height) * mpp) / this.metresPerUnit;
		for (const { name, points } of this.rivers) {
			const widths = name.measured(this.pen);
			const gap = 0.1 * name.size;
			const course: number[] = [];
			const stride = 3 * 2 ** Math.max(0, Math.round(Math.log2(mpp / 25)));
			for (let i = 0; i < points.length; i += stride) {
				const at =
					Math.hypot(points[i] - x, points[i + 1] - y) < reach && project(points[i], points[i + 1]);
				const seen =
					at &&
					heightAt(points[i], points[i + 1]) > 0.3 && // its course runs on under the sea
					at[0] > 20 &&
					at[0] < camera.width - 20 &&
					at[1] > 80 &&
					at[1] < camera.height - 20;
				course.push(seen ? at[0] : NaN, seen ? at[1] : NaN);
			}
			let inView = 0;
			for (let i = 2; i < course.length; i += 2)
				inView += Math.hypot(course[i] - course[i - 2], course[i + 1] - course[i - 1]) || 0;
			if (inView < RIVER_IN_VIEW) continue;
			const arc = straightest(course, sum(widths) + gap * widths.length);
			if (!arc) continue;
			const beside = 0.75 * name.size + Math.min(400, 15 * halfway(points) ** 1.5) / 2 / mpp;
			writeAlong(
				name,
				{ ...arc, cx: arc.cx + arc.dy * beside, cy: arc.cy - arc.dx * beside },
				widths,
				gap,
				APART.river
			);
		}

		// Battlefields, and forts that still guard the land.
		if (mpp > 1.2 && mpp < 500)
			for (const { x, y, up, year, number } of this.fields) {
				const [east, south] = this.sites.get(`battles/${number}`) ?? [];
				if (!east && mpp < 40) continue;
				const at = east ? project(east, south) : project(x, y, up);
				if (!at || at[2] > 5) continue;
				const away = (t: Town) => Math.hypot(t.x - x, t.y - y);
				const near = this.towns.reduce(
					(best, t) => (away(t) < away(best) ? t : best),
					this.towns[0]
				);
				const name = `Battle of ${near ? `${near.name}, ` : ''}${year}`;
				this.pen.font = font(12, true);
				const half = this.pen.measureText(name).width / 2;
				const box = { left: at[0] - half, top: at[1] - 7, right: at[0] + half, bottom: at[1] + 22 };
				if (!free(APART.summit, box)) continue;
				this.swords(at[0], at[1]);
				this.write(name, at[0], at[1] + 15, 12, summit);
			}
		if (mpp > 40 && mpp < 500)
			for (const { x, y, up, number } of this.forts) {
				const [east, south] = this.sites.get(`works/${number}`) ?? [];
				const at = project(east ?? x, south ?? y, up);
				if (!at || at[2] > 5) continue;
				const box = { left: at[0] - 5, top: at[1] - 6, right: at[0] + 5, bottom: at[1] + 6 };
				if (free(4, box)) this.tower(at[0], at[1]);
			}

		// Armies: a banner, until they can be seen themselves.
		if (mpp > 1.2 && mpp < 250)
			for (const { road, arms } of this.armies.marches) {
				if (!road?.length) continue;
				const half = 2 * Math.floor(road.length / 4);
				const at = project(road[half], road[half + 1]);
				if (at && at[2] < 5) this.banner(at[0], at[1], arms.field);
			}

		// Market towns: a coin.
		if (mpp > 40 && mpp < 900)
			for (const { x, y, up } of this.markets) {
				// Over the name of its greatest town, if that stands.
				const town = this.towns.find((t) => Math.hypot(t.x - x, t.y - y) < 10);
				const at = town ? project(town.x, town.y) : project(x, y, up);
				if (!at || at[2] > 5) continue;
				const [sx, sy] = [at[0], at[1] - (town ? 20 : 0)];
				if (free(3, { left: sx - 7, top: sy - 7, right: sx + 7, bottom: sy + 7 }))
					this.coin(sx, sy);
			}

		// Holy places: the sign of the faith on a disc.
		if (mpp > 40 && mpp < 1500)
			for (const { x, y, up, sign } of this.shrines) {
				const at = project(x, y, up);
				if (!at || at[2] > 5) continue;
				const [sx, sy] = at;
				if (free(3, { left: sx - 10, top: sy - 10, right: sx + 10, bottom: sy + 10 }))
					this.shrine(sx, sy, SIGNS[sign]);
			}

		// Summits and volcanoes: named in the clearing in front of the peak, or over it in a tilted view, else beside it.
		for (const { x, y, name, height, wide } of this.points) {
			const at = project(x, y);
			if (!at || at[2] * mpp > 1000 || at[2] > 5) continue;
			const [sx, sy] = at;
			this.pen.font = font(15, true);
			const half = this.pen.measureText(name).width / 2 + 3;
			const clear = wide / mpp / at[2];
			const spot = [
				[sx, pitch > 0.4 ? sy - 40 - clear : sy + 2 + clear],
				[sx + 14 + clear + half, sy - 26],
				[sx - 14 - clear - half, sy - 26]
			].find(([cx, top]) =>
				free(APART.summit, { left: cx - half, top, right: cx + half, bottom: top + 32 })
			);
			if (!spot) continue;
			this.write(name, spot[0], spot[1] + 9, 15, summit);
			this.write(height, spot[0], spot[1] + 24, 11, { ...summit, ink: atlas.inkFaded });
		}
	}

	/** At night names on land are pale over dark, as those on water always are. */
	private lettering(style: Lettering): Lettering {
		return this.night > 0.6 && style.halo === atlas.parchment
			? { ...style, ink: atlas.parchment, halo: atlas.nightDeep }
			: style;
	}

	/** A bent arrow that widens towards its head, from `a` to `b` on the screen. */
	private arrow(a: number[], b: number[], colour: number): void {
		const { pen } = this;
		const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
		const long = Math.hypot(dx, dy);
		if (long < 12) return;
		const [ux, uy] = [dx / long, dy / long];
		const wide = Math.min(7, 2 + long / 16);
		// At t of the way, `off` pixels to the side of a line that bows out by a sixth of its length.
		const at = (t: number, off: number) => {
			const bow = off + (long / 1.5) * t * (1 - t);
			return [a[0] + dx * t - uy * bow, a[1] + dy * t + ux * bow] as const;
		};
		const neck = 1 - Math.min(0.5, (2.6 * wide) / long);
		pen.beginPath();
		for (let k = 0; k <= 8; k++) pen.lineTo(...at((neck * k) / 8, wide * (0.15 + 0.045 * k)));
		pen.lineTo(...at(neck - 0.02, 1.25 * wide));
		pen.lineTo(...at(1, 0));
		pen.lineTo(...at(neck - 0.02, -1.25 * wide));
		for (let k = 8; k >= 0; k--) pen.lineTo(...at((neck * k) / 8, -wide * (0.15 + 0.045 * k)));
		pen.closePath();
		pen.strokeStyle = css(this.lettering(land).halo, 0.9);
		pen.lineWidth = 3;
		pen.stroke();
		pen.fillStyle = css(darker(colour), 0.95);
		pen.fill();
	}

	/** A coat of arms whose box begins at (x, y). */
	private shield(arms: Arms, x: number, y: number, size: number): void {
		const { pen } = this;
		pen.save();
		pen.translate(x, y);
		pen.scale(size, size);
		const rim = new Path2D(SHIELD);
		[pen.lineWidth, pen.strokeStyle] = [5, css(this.lettering(land).halo, 0.8)];
		pen.stroke(rim);
		pen.save();
		pen.clip(rim);
		for (const [path, colour, left, top, scale] of layers(arms)) {
			pen.save();
			pen.translate(left, top);
			pen.scale(scale, scale);
			pen.fillStyle = css(colour, 1);
			pen.fill(new Path2D(path));
			pen.restore();
		}
		pen.restore();
		[pen.lineWidth, pen.strokeStyle] = [1.6, css(atlas.ink)];
		pen.stroke(rim);
		pen.restore();
	}

	/** Two crossed swords, where a battle was fought. */
	private swords(x: number, y: number): void {
		const { pen } = this;
		const { ink, halo } = this.lettering(land);
		pen.beginPath();
		for (const s of [-1, 1]) {
			pen.moveTo(x - 6 * s, y - 6);
			pen.lineTo(x + 6 * s, y + 6);
			pen.moveTo(x + 1.5 * s, y + 5.5);
			pen.lineTo(x + 5.5 * s, y + 1.5);
		}
		for (const [wide, colour] of [
			[4, css(halo, 0.85)],
			[1.4, css(ink)]
		] as const) {
			[pen.lineWidth, pen.strokeStyle] = [wide, colour];
			pen.stroke();
		}
	}

	/** A banner on its pole: an army. */
	private banner(x: number, y: number, colour: number): void {
		const { pen } = this;
		const { ink, halo } = this.lettering(land);
		pen.beginPath();
		pen.moveTo(x, y);
		pen.lineTo(x, y - 26);
		[pen.lineWidth, pen.strokeStyle] = [4, css(halo, 0.85)];
		pen.stroke();
		[pen.lineWidth, pen.strokeStyle] = [1.5, css(ink, 0.9)];
		pen.stroke();
		pen.beginPath();
		for (const [dx, dy] of [
			[0.5, -26],
			[20, -26],
			[15, -20],
			[20, -14],
			[0.5, -14]
		])
			pen.lineTo(x + dx, y + dy);
		pen.closePath();
		[pen.lineWidth, pen.strokeStyle, pen.fillStyle] = [2, css(halo, 0.85), css(colour, 1)];
		pen.stroke();
		pen.fill();
	}

	/** A faith's sign on a disc: a holy place. */
	private shrine(x: number, y: number, sign: string): void {
		const { pen } = this;
		pen.beginPath();
		pen.arc(x, y, 9, 0, 2 * Math.PI);
		[pen.lineWidth, pen.strokeStyle, pen.fillStyle] = [1.5, css(atlas.ink), css(atlas.parchment)];
		pen.fill();
		pen.stroke();
		pen.save();
		pen.translate(x - 7, y - 7);
		pen.scale(14 / 24, 14 / 24);
		pen.fillStyle = css(0xa8432f);
		pen.fill(new Path2D(sign));
		pen.restore();
	}

	/** A small tower with battlements: a fort. */
	private tower(x: number, y: number): void {
		const { pen } = this;
		const { ink, halo } = this.lettering(land);
		pen.beginPath();
		for (const [dx, dy] of [
			[-3, 5],
			[-3, -2],
			[-4, -2],
			[-4, -5],
			[-2, -5],
			[-2, -3.5],
			[-1, -3.5],
			[-1, -5],
			[1, -5],
			[1, -3.5],
			[2, -3.5],
			[2, -5],
			[4, -5],
			[4, -2],
			[3, -2],
			[3, 5]
		])
			pen.lineTo(x + dx, y + dy);
		pen.closePath();
		[pen.lineWidth, pen.strokeStyle, pen.fillStyle] = [2.5, css(halo, 0.85), css(ink, 0.9)];
		pen.stroke();
		pen.fill();
	}

	/** A gold coin with a square hole: a market. */
	private coin(x: number, y: number): void {
		const { pen } = this;
		for (const [r, colour] of [
			[7, css(atlas.ink, 0.85)],
			[5.8, '#d9a93c'],
			[4.4, '#edcf78']
		] as const) {
			pen.fillStyle = colour;
			pen.beginPath();
			pen.arc(x, y, r, 0, 2 * Math.PI);
			pen.fill();
		}
		pen.fillStyle = css(atlas.ink, 0.9);
		pen.fillRect(x - 1.6, y - 1.6, 3.2, 3.2);
	}

	/** Marks a town: a dot, in a ring if it is a city, in two if it is the capital. */
	private mark(x: number, y: number, kind: number): void {
		const { pen } = this;
		const { ink, halo } = this.lettering(land);
		for (const [r, colour] of [
			[[7, 5.5, 4, 3.5][kind], css(halo, 0.9)],
			[[5.5, 4, 2.5, 2][kind], css(ink)],
			[[4, 2.7, 0, 0][kind], css(halo)],
			[[2, 1.3, 0, 0][kind], css(ink)]
		] as const) {
			pen.fillStyle = colour;
			pen.beginPath();
			pen.arc(x, y, r, 0, 2 * Math.PI);
			pen.fill();
		}
	}

	/** Writes `text` centred on (x, y), over a halo. */
	private write(
		text: string,
		x: number,
		y: number,
		size: number,
		style: Lettering,
		angle = 0
	): void {
		const { pen } = this;
		const { ink, halo, italic } = this.lettering(style);
		pen.save();
		pen.translate(x, y);
		pen.rotate(angle);
		pen.font = font(size, italic);
		pen.strokeStyle = css(halo, 0.85);
		pen.lineWidth = size / 3.2;
		pen.fillStyle = css(ink);
		pen.strokeText(text, 0, 0.33 * size);
		pen.fillText(text, 0, 0.33 * size);
		pen.restore();
	}
}

/**
 * A range's arc as the view shows it (screen pixels): through its projected ends and middle, turned to read left to
 * right and never too steep to read; null if any of it lies behind the eye.
 */
export function onScreen(
	arc: Arc,
	project: (x: number, y: number) => [number, number, number] | null
): Arc | null {
	const at = (t: number) => project(...pointOn(arc, t));
	let [a, b] = [at(-arc.length / 2), at(arc.length / 2)];
	const middle = at(0);
	if (!a || !b || !middle || middle[2] > 5) return null;
	if (b[0] < a[0]) [a, b] = [b, a];
	const [x, y] = [b[0] - a[0], b[1] - a[1]];
	const slope = Math.atan2(y, x);
	const angle = Math.max(-STEEPEST, Math.min(STEEPEST, slope));
	const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
	const length = Math.hypot(x, y) * Math.cos(slope - angle);
	// How far the middle bows out of the line between the ends, along the normal (−dy, dx).
	const bow = -(middle[0] - (a[0] + b[0]) / 2) * dy + (middle[1] - (a[1] + b[1]) / 2) * dx;
	return { cx: middle[0], cy: middle[1], dx, dy, k: (-4 * bow) / length ** 2, t2: 0, length };
}

/**
 * The arc of the stretch of a course (screen points [x0, y0, ...], NaN out of view), `length` pixels long, that bends least
 * away from an arc; null if none is long enough, or fit to write along.
 */
export function straightest(course: number[], length: number): Arc | null {
	let best: Arc | null = null;
	let least = 4; // pixels the course may stray from the name's line
	for (let from = 0; from + 4 <= course.length; from += 2) {
		let [to, run] = [from, 0];
		while (run < length && to + 4 <= course.length) {
			run += Math.hypot(course[to + 2] - course[to], course[to + 3] - course[to + 1]);
			to += 2;
		}
		if (!(run >= length)) continue; // too short, or partly out of view
		const stretch = course.slice(from, to + 2);
		const arc = fitArc(stretch);
		if (arc.length < 0.8 * length || Math.abs(Math.atan2(arc.dy, arc.dx)) > STEEPEST_RIVER)
			continue;
		let stray = 0;
		for (let i = 0; i < stretch.length; i += 2) {
			const [x, y] = [stretch[i] - arc.cx, stretch[i + 1] - arc.cy];
			const [t, u] = [x * arc.dx + y * arc.dy, y * arc.dx - x * arc.dy];
			stray = Math.max(stray, Math.abs(u - arc.k * (t * t - arc.t2)));
		}
		if (stray < least) [best, least] = [arc, stray];
	}
	return best;
}
