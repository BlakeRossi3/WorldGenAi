import {
	Color,
	Float32BufferAttribute,
	Group,
	InstancedBufferGeometry,
	InstancedInterleavedBuffer,
	InterleavedBufferAttribute,
	Mesh
} from 'three';
import type { MapInfo } from '#lib/data/contract.ts';
import { FAIRS } from '#lib/data/history.ts';
import type { Arms } from '#lib/data/arms.ts';
import { BORDER, type Building, type TerrainTile } from '#lib/data/tiles.ts';
import { hash } from './cells.ts';
import { material } from './easel.ts';
import { builtFrom, pastLibrary } from './past.ts';
import { airLibrary, lightLibrary, placeLibrary, type Shared } from './space.ts';
import { cover, dryLimit, ground, readGround, TREE_STRIDE } from './vegetation.ts';

/*
 * People, their herds and boats, and wild animals (TIME-050, D-071, D-108): one instance each, a person, a beast and four plain
 * things, of which the shader keeps what it needs, walking to and fro between two spots. Which of them are there depends on the year (past.ts) and the hour.
 */

/** Floats a creature in populate's output. */
export const LIFE_STRIDE = 12;

/** What they are: people on their way and at work, boats, pack horses, carts, soldiers on foot and on horseback, those who keep a feast, those at a fair, pilgrims, those who watch from a wall, woodcutters; masons at a town's wall or a great work, builders at a house, those who dig or cut stone, arrows; from HERD on tame animals, from WILD on wild ones, both plus a place in SPECIES. */
export const [
	WALKER,
	WORKER,
	BOAT,
	PACK,
	CART,
	SOLDIER,
	RIDER,
	DANCER,
	BUYER,
	PILGRIM,
	GUARD,
	FELLER,
	MASON,
	BUILDER,
	DIGGER,
	ARROW,
	HERD,
	WILD
] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 20, 30];

/** Animals: how long and high they are, metres, how stout, and how much further up or down than a horse's their neck is, radians; how wide, high and far back their horns or ears go, as shares of that; the darkest and the palest of them. */
const SPECIES = [
	[1.2, 0.85, 1.35, 0.5, 0.07, -0.05, 0.03, 'vec3(0.62, 0.58, 0.5)', 'vec3(0.86, 0.83, 0.76)'], // sheep
	[1.2, 0.8, 1.1, 0.35, 0.06, 0.16, 0.12, 'vec3(0.28, 0.21, 0.16)', 'vec3(0.8, 0.76, 0.68)'], // goats
	[2.2, 1.35, 1.3, 0.62, 0.14, 0.1, 0, 'vec3(0.25, 0.17, 0.12)', 'vec3(0.7, 0.52, 0.38)'], // cattle
	[2.2, 1.5, 1, 0, 0.03, 0.06, 0, 'vec3(0.2, 0.14, 0.1)', 'vec3(0.55, 0.42, 0.3)'], // horses
	[2.7, 2, 0.9, -0.15, 0.03, 0.04, 0, 'vec3(0.55, 0.42, 0.28)', 'vec3(0.74, 0.6, 0.42)'], // camels
	[1.8, 1.15, 1.05, 0.25, 0.16, 0.38, 0.06, 'vec3(0.36, 0.3, 0.25)', 'vec3(0.66, 0.62, 0.56)'], // reindeer
	[1.7, 1.15, 0.85, -0.2, 0.13, 0.32, 0.05, 'vec3(0.4, 0.27, 0.17)', 'vec3(0.56, 0.4, 0.26)'], // deer
	[1.4, 0.95, 0.8, -0.2, 0.05, 0.26, 0.08, 'vec3(0.6, 0.45, 0.28)', 'vec3(0.76, 0.62, 0.42)'] // antelopes
] as const;

/** Metres a device pixel below which bodies are round. */
const ROUND = 0.12;
/** The same, below which they are finely made. */
const FINE = 0.03;

/**
 * Who lives on a tile of the finest zoom, LIFE_STRIDE floats each: the two spots they go between (metres from the tile's corner), the
 * ground's height at both, what they are, a look (0–1), and when they are there (past.ts): the rank of their place and how far
 * that must have grown; then the shares of the sun and the sky the hills leave them. The rest as plantTrees has it.
 */
export function populate(
	tile: TerrainTile,
	map: MapInfo,
	x0: number,
	y0: number,
	pixel: number,
	snowline: [number, number],
	seed: number,
	trees: Float32Array
): Float32Array {
	const size = map.tileSize;
	const width = size * pixel;
	const out: number[] = [];
	let draw = 0;
	/** The next random number, 0 to 1. */
	const random = () => (hash(hash(x0, y0, seed), draw++, 77) >>> 0) / 2 ** 32;
	const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < width;
	const pixelAt = (x: number, y: number) => Math.floor(y / pixel) * size + Math.floor(x / pixel);
	const high = (x: number, y: number) => {
		const [p, q] = [x / pixel + BORDER - 0.5, y / pixel + BORDER - 0.5];
		const [i, j] = [Math.floor(p), Math.floor(q)];
		const at = (a: number, b: number) => tile.elevation[(j + b) * (size + 2 * BORDER) + i + a];
		const row = (b: number) => at(0, b) + (at(1, b) - at(0, b)) * (p - i);
		return row(0) + (row(1) - row(0)) * (q - j);
	};
	const add = (
		a: number[],
		b: number[],
		kind: number,
		look: number,
		rank: number,
		from: number
	) => {
		const p = pixelAt(a[0], a[1]);
		const [za, zb] = [high(a[0], a[1]), high(b[0], b[1])];
		// Nobody walks through a bank or over a hollow.
		if (Math.abs(high((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) - (za + zb) / 2) > 0.6) return;
		const light = [1 - tile.shadow[p] / 255, tile.sky[p] / 255];
		out.push(...a, ...b, za, zb, kind, look, rank, Math.min(0.95, from), ...light);
	};
	/** How far one can go from (x, y) without leaving where `free` holds, the best of eight ways: the end, or null if nowhere. */
	const stretch = (x: number, y: number, most: number, free: (p: number) => boolean) => {
		let [best, end]: [number, number[] | null] = [0, null];
		const first = random();
		for (let k = 0; k < 8; k++) {
			const turn = (k / 8 + first) * 2 * Math.PI;
			const [e, s] = [Math.cos(turn), Math.sin(turn)];
			let far = 0;
			while (far < most && inside(x + (far + 1) * e, y + (far + 1) * s)) {
				if (!free(pixelAt(x + (far + 1) * e, y + (far + 1) * s))) break;
				far++;
			}
			if (far > best) [best, end] = [far, [x + far * e, y + far * s]];
		}
		return best > 8 ? end : null;
	};
	const since = (p: number) =>
		tile.rank[p] === 255 ? 0.5 : builtFrom(tile.use[p] / 255, tile.rank[p]) + 0.05;

	// Along the streets and roads, here and there with a pack horse or a cart.
	for (let k = 0; k < 420; k++) {
		const [x, y] = [random() * width, random() * width];
		const p = pixelAt(x, y);
		if (tile.road[p] > 6 || tile.cover[p]) continue;
		const open = tile.rank[p] === 255;
		if (open && random() < 0.6) continue;
		const end = stretch(x, y, 45, (at) => tile.road[at] < 20 && !tile.cover[at]);
		const luck = random() * (open ? 1 : 5);
		const kind = luck < 0.2 ? PACK : luck < 0.4 ? CART : WALKER;
		if (end) add([x, y], end, kind, random(), tile.rank[p], since(p));
		if (end && open)
			for (let n = 0; n < 3; n++)
				add([x + 2 * n * random(), y + 2 * n * random()], end, PILGRIM, random(), 255, since(p));
	}
	// At work around their houses, and buying and selling at the stalls.
	for (const { x, y, way, depth, kind } of tile.buildings) {
		if ((kind > 1 && kind !== 9) || random() > (kind ? 0.7 : 0.4)) continue;
		const [off, along] = [(random() < 0.5 ? 1 : -1) * (depth / 2 + 1.5), 6 * (random() - 0.5)];
		const a = [x * width - way[1] * off, y * width + way[0] * off];
		const b = [a[0] + along * way[0], a[1] + along * way[1]];
		if (!inside(a[0], a[1]) || !inside(b[0], b[1])) continue;
		const p = pixelAt(x * width, y * width);
		add(a, b, WORKER, random(), tile.rank[p], builtFrom(tile.use[p] / 255, tile.rank[p]) + 0.05);
	}
	// Around the fire, the pole or the tables of a feast (buildings.ts).
	for (const { x, y, depth, kind } of tile.buildings) {
		if (kind !== 32 || depth < 1.5) continue;
		const [a, p] = [[x * width, y * width], pixelAt(x * width, y * width)];
		for (let n = 14 + Math.floor(10 * random()); n > 0; n--) {
			const [far, turn] = [6 + 2.2 * random(), 2 * Math.PI * random()];
			const b = [a[0] + far * Math.cos(turn), a[1] + far * Math.sin(turn)];
			if (inside(b[0], b[1])) add(a, b, DANCER, random(), tile.rank[p], 0.42);
		}
	}
	// Up and down between the stalls of a fair.
	for (const { x, y, way, depth, kind } of tile.buildings) {
		if (kind !== 34) continue;
		for (let n = 0; n < 3; n++) {
			const off = depth / 2 + 1 + 2 * random();
			const a = [x * width - way[1] * off, y * width + way[0] * off];
			const far = 24 * (random() - 0.5);
			const b = [a[0] + far * way[0], a[1] + far * way[1]];
			if (inside(a[0], a[1]) && inside(b[0], b[1]))
				add(a, b, BUYER, random(), tile.rank[pixelAt(a[0], a[1])], 0.42);
		}
	}
	// On the walls: the height of the wall in place of the ground's at the other end.
	const towers = tile.buildings.filter(({ kind }) => kind === 5);
	for (const { x, y, way, width: long, height, kind } of tile.buildings) {
		if (kind !== 4 || long < 8) continue;
		const p = pixelAt(x * width, y * width);
		for (let n = 0; n < 4; n++) {
			const ends = [n / 4 - 0.5, (n + 0.8) / 4 - 0.5].map((at) => at * (long - 1));
			const [a, b] = ends.map((at) => [x * width + at * way[0], y * width + at * way[1]]);
			const under = (t: Building) =>
				Math.hypot(t.x * width - (a[0] + b[0]) / 2, t.y * width - (a[1] + b[1]) / 2) < 7;
			if (towers.some(under)) continue;
			const light = [1 - tile.shadow[p] / 255, tile.sky[p] / 255];
			out.push(...a, ...b, high(x * width, y * width), height, GUARD, random(), tile.rank[p], 0.7);
			out.push(...light);
		}
	}
	// Where something is built or dug, some at it, a step away, and some who bring or fetch loads.
	for (const { x, y, way, width: long, depth, height, kind, look } of tile.buildings) {
		const [mx, my, p] = [x * width, y * width, pixelAt(x * width, y * width)];
		const crew = (kind: number, a: number[], b: number[], look: number, from: number) => {
			if (inside(a[0], a[1]) && inside(b[0], b[1])) add(a, b, kind, look, tile.rank[p], from);
		};
		/** So far along a building's front and out from its wall, on one side or the other. */
		const beside = (along: number, off: number, side = 1) => [
			mx + along * way[0] - side * (depth / 2 + off) * way[1],
			my + along * way[1] + side * (depth / 2 + off) * way[0]
		];
		const [at, own] = [(long - 2) * (random() - 0.5), look / 255];
		if (kind === 4 && own < 1) {
			const from = 0.6 + 0.04 * own; // (buildings.ts)
			for (const side of [-1, 1]) {
				for (let n = Math.ceil(long / 9); n > 0; n--) {
					const along = (long - 2) * (random() - 0.5);
					const had = out.length;
					crew(MASON, beside(along, 0.8, side), beside(along, -0.2, side), random(), from);
					// Every other one is up on the scaffold, which rises with the wall: its height, below 0, in place of the ground's at the other end.
					if (n % 2 && out.length > had) out[had + 5] = -height;
				}
				crew(MASON, beside(-at, 2, side), beside(at, 16, side), random(), from);
			}
		} else if (kind < 2) {
			const from = builtFrom(tile.use[p] / 255, tile.rank[p]) + 0.05;
			crew(BUILDER, beside(at, 1.6), beside(at, 0.6), own, from);
			crew(BUILDER, beside(-at, 1.6), beside(-at, 9), own, from);
		} else if (kind === 13 && own === 1) {
			// For water, and to hear what is new.
			for (let n = 0; n < 5; n++) {
				const turn = 2 * Math.PI * random();
				const out = (far: number) => [mx + far * Math.cos(turn), my + far * Math.sin(turn)];
				crew(n ? BUYER : WORKER, out(1.9), out(n < 3 ? 2.4 : 12), random(), 0.42);
			}
		} else if ((kind === 13 || kind === 18) && own < 1)
			for (let n = kind === 13 ? 10 : 1; n > 0; n--) {
				const [turn, near] = [2 * Math.PI * random(), kind === 18 ? 1.4 : 3.5];
				const out = (far: number) => [mx + far * Math.cos(turn), my + far * Math.sin(turn)];
				crew(DIGGER, out(near), out(n > 4 ? 14 : near - 1), random(), kind === 13 ? 0.42 : 0.7);
			}
	}
	// By the trees that fall next (trees.ts), those who fell them.
	for (let k = 0; k < trees.length; k += TREE_STRIDE) {
		const [high, shape, stool] = [trees[k + 3], trees[k + 4], trees[k + 15]];
		const [rank, clears, felled] = trees.subarray(k + 16, k + 19);
		if (clears < 1.5 || felled < 0 || rank > 250 || high <= 7 || shape > 7 || stool > 1.5) continue;
		if ((trees[k + 5] * 57.3) % 1 >= 0.5) continue;
		const [turn, at] = [447.99 * trees[k + 5], [trees[k], trees[k + 1]]];
		const by = [at[0] - 1.5 * Math.cos(turn), at[1] - 1.5 * Math.sin(turn)];
		if (inside(by[0], by[1])) add(by, at, FELLER, trees[k + 5], rank, felled);
	}
	const g = ground();
	for (let k = 0; k < 14; k++) {
		const [x, y] = [random() * width, random() * width];
		const [i, j] = [Math.floor(x / pixel), Math.floor(y / pixel)];
		const p = j * size + i;
		const line = snowline[0] + ((snowline[1] - snowline[0]) * (j + 0.5)) / size;
		readGround(tile, map, x0, y0, pixel, line, i, j, g);
		const [use, way] = [tile.use[p] / 255, 2 * Math.PI * random()];
		const go = (from: number[], far: number) => [
			from[0] + far * Math.cos(way),
			from[1] + far * Math.sin(way)
		];
		if (tile.cover[p]) {
			// One boat on such a stretch of water, at most.
			if (k || random() > 0.4 || tile.depth[p] < 6) continue;
			const end = stretch(x, y, 120, (at) => tile.cover[at] > 0 && tile.depth[at] > 4);
			if (end) add([x, y], end, BOAT, random(), 255, 0);
		} else if (use > 0.1 && use < 0.68 && k > 3) {
			// In the fields.
			if (random() < 0.3 && inside(...(go([x, y], 9) as [number, number])))
				add([x, y], go([x, y], 9), WORKER, random(), tile.rank[p], 1.1 - use / 0.7);
		} else if (k < 3 && use < 0.68 && g.slope < 0.4 && g.snow < 0.5) {
			// A herd; no more than one of the tame kind and one of the wild.
			const tame = use > 0.1 && k < 1;
			if ((!tame && (use > 0.05 || cover(g) > 0.45)) || random() > (tame ? 0.5 : 0.3)) continue;
			const pick = random();
			const dry = g.rain < 1.4 * dryLimit(g.t);
			const kind = tame
				? g.t < 1
					? 5
					: dry && g.t > 16
						? pick < 0.4
							? 4
							: 1
						: g.slope > 0.2
							? 1
							: pick < 0.45
								? 0
								: pick < 0.85
									? 2
									: 3
				: g.t < 1
					? 5
					: g.t < 17
						? 6
						: 7;
			for (let n = 4 + Math.floor(12 * random()); n > 0; n--) {
				const a = [x + 26 * (random() - 0.5) * (0.5 + random()), y + 26 * (random() - 0.5)];
				const b = go(a, 4 + 5 * random());
				if (!inside(a[0], a[1]) || !inside(b[0], b[1])) continue;
				const at = pixelAt(a[0], a[1]);
				if (tile.cover[at] || tile.use[at] > 178) continue;
				if (tame) add(a, b, HERD + kind, random(), tile.rank[p], 1.05 - use / 0.7);
				else add(a, b, WILD + kind, random(), 255, pick);
			}
		}
	}
	return new Float32Array(out);
}

/** Whether one of a kind, with this look, is out in such a year, season and hour; the shader asks what hangs on their place. `from`: how far that must have grown, below 0 at a great work. */
export function abroad(kind: number, look: number, shared: Shared, from = 0): boolean {
	const [night, year, others] = [shared.uNight.value, shared.uYear.value, shared.uHere.value[3]];
	const [turn, seasons] = shared.uSeason.value;
	const day = night < 0.35;
	if (kind < 2) return night <= 0.35 + 0.5 * look; // then they go home
	if (kind === DANCER) return !seasons || turn > 0.5 ? night > 0.3 : night < 0.6;
	if (kind === BUYER) return seasons > 0.5 && turn < 0.5 && night < 0.6;
	if (kind === GUARD) return shared.uWalled.value > 0.5 && look < (others > 1.5 ? 1 : 0.1); // a few on watch, all in a siege
	if (kind === PILGRIM) return day && others < 1.5 && look < others; // near a holy place
	if (kind === BUILDER) return day && (look * 61.7 + Math.floor(year / 10) * 0.618) % 1 < 0.03; // where the scaffolds are (buildings.ts)
	if (kind === MASON) return day && (from < 0 || shared.uWalled.value > 1.5); // at great works (works.ts), or as a wall goes up
	if (kind === DIGGER) return day;
	return kind !== FELLER || (day && (look * 91.7 + Math.floor(year / 10) * 0.0309) % 1 > 0.97);
}

const common = /* glsl */ `
precision highp float;
precision highp int;
in vec3 aPosition; // on a person or a beast, metres ahead, to the left and up (a beast's in lengths and heights of its kind); on a plain thing the way from its middle, -1 to 1
in vec4 aNormal;   // which way it faces, and the part it is of (see parts)
in vec4 aWay;      // from one spot to the other, metres from the tile's corner; in an army (army.ts), where they are and which way they go
in vec4 aWho;      // height of the ground there and there; what they are, look
in vec4 aSince;    // rank of their place and how far that must have grown (in an army, metres walked, and -1; -1.1 if they fight, -1.2 to -1.4 as they fall, -2 if not there); shares of the sun and the sky (in an army how far into a blow they are and how well covered, 0 to 1; how steeply an arrow climbs, and how high it is)
uniform vec2 uCorner; // the tile's corner, metres from the point looked at
uniform vec2 uOrigin; // the same as shares of the map
uniform vec2 uBounds; // width and height of the map, metres
uniform float uTime;
uniform vec2 uSeason; // see seasons.ts
${placeLibrary}
${pastLibrary}
const vec4 SIZES[${SPECIES.length}] = vec4[](${SPECIES.map((s) => `vec4(${s.slice(0, 4).join(', ')})`).join(', ')});
const vec3 HORNS[${SPECIES.length}] = vec3[](${SPECIES.map((s) => `vec3(${s.slice(4, 7).join(', ')})`).join(', ')});
// Whether they are there, for those who are out at all (see abroad).
bool present(int kind, float own, vec4 past) {
	float craft = 5.0 * past.g;
	if (aSince.y < 0.0) return aSince.y > -1.5;
	if (kind >= ${WILD}) return past.r < 0.3 * aSince.y; // hunted, and driven off by the fields
	if (kind == ${BOAT}) return past.r > 0.04 + 0.4 * own && craft > 0.9;
	if (kind == ${DANCER}) return craft > 0.9 && grown(aSince.x, past) > aSince.y;
	if (kind == ${BUYER}) return craft > ${FAIRS.toFixed(1)} && grown(aSince.x, past) > aSince.y;
	if (kind == ${GUARD}) return craft > 2.6 && grown(aSince.x, past) > aSince.y;
	if (kind == ${MASON}) return craft > 3.9 && grown(aSince.x, past) > aSince.y && grown(aSince.x, past) < aSince.y + 0.04 && grown(aSince.x, texture(uOnce, uOrigin + aWay.xy / uBounds)) < aSince.y; // not where it stood before
	if (kind == ${DIGGER} && craft < 1.8) return false;
	if (kind == ${FELLER}) return felling(aWho.w, uTime) < 0.2 && craft > 0.9 && grown(aSince.x, past) > 0.3 && past.b > aSince.y;
	if (kind < 2 && aSince.y < 0.36 && camped(aSince.x, past)) return true;
	return grown(aSince.x, past) > aSince.y && (kind != ${PACK} || craft > 2.4) && (kind != ${CART} || craft > 1.75);
}
const int SKIRT = 6, HAIR = 7, CLOAK = 8, TRUNK = 9, NECK = 10, TAIL = 15, HORN = 16, THING = 17; // legs 2 and 3, and 11 to 14; arms 4 and 5
vec2 turned(vec2 p, float a) { return vec2(cos(a) * p.x + sin(a) * p.y, cos(a) * p.y - sin(a) * p.x); }
// How far an axe, a mason's hammer or a pick is raised, radians: slowly up, and down.
float axe(int kind, float look) {
	float beat = fract((kind == ${FELLER} ? 0.45 : kind == ${DIGGER} ? 0.4 : 0.9) * uTime + 13.0 * look);
	return mix(kind == ${DIGGER} ? -0.9 : -0.2, kind == ${FELLER} || kind == ${DIGGER} ? 1.9 : 0.8, beat < 0.75 ? smoothstep(0.0, 0.7, beat) : 1.0 - smoothstep(0.75, 0.85, beat));
}
// What a soldier fights with: 0 a spear or a banner, 1 a sword, 2 an axe.
int weapon(float look, float craft, bool rides) {
	float arm = fract(look * 47.3);
	return rides || look > 0.9 || arm < 0.5 ? 0 : craft > 2.4 && arm < 0.85 ? 1 : 2;
}
// A beast of a species, 'big' times its usual size: a point on it, its normal, its stride and how far its head is down.
vec3 beast(int species, float big, float swing, float down, float sway, int part, inout vec3 n) {
	vec4 size = SIZES[species];
	vec3 p = aPosition, horn = HORNS[species];
	if (part == HORN) {
		if (horn.y > 0.2 && sway > 0.0) horn = vec3(0.05, 0.03, 0.0); // hinds have ears alone
		p = vec3(0.45 - horn.z * p.y * p.y, horn.x * p.y, 1.19 + horn.y * p.y * p.y) + (horn.y > 0.2 ? 0.6 : 1.0) * vec3(p.x, 0.0, p.z);
	}
	vec3 much = vec3(size.x, size.x, size.y);
	p.y *= part == TRUNK ? size.z : 1.0;
	if (part == TRUNK) p.z = 0.8 + (species == 0 ? 1.35 : species == 2 ? 1.2 : 1.0) * (p.z - 0.8);
	if (part == NECK && species < 3) p.y *= 1.3;
	if (part == TAIL) p.y += 0.2 * sway * (0.85 - p.z);
	p *= much;
	n = normalize(n / much);
	if (part > TRUNK + 1 && part < TAIL) {
		float ahead = part < 13 ? 1.0 : -1.0, side = part % 2 == 1 ? 1.0 : -1.0, stride = swing * ahead * side;
		p.x += 0.33 * stride * max(0.0, 0.6 * size.y - p.z);
		p.z += 0.1 * size.y * max(0.0, stride) * smoothstep(0.5 * size.y, 0.1 * size.y, p.z); // lifted
	}
	if (part == NECK || part == HORN) {
		vec2 root = vec2(0.24, 0.8) * much.xz;
		float a = size.w + down * (species == 4 ? 1.75 : 1.35 - 0.5 * size.w);
		p.xz = root + turned(p.xz - root, a) * (species == 4 ? 1.3 : species < 3 ? 0.75 : 1.0);
		n.xz = turned(n.xz, a);
	}
	return big * p;
}
// Where a corner of theirs is: metres east and south of the point looked at and above the sea; and what they look like there.
vec3 body(out vec3 n, out float above) {
	int kind = int(aWho.z + 0.5), part = int(aNormal.w + 0.5);
	float look = aWho.w, own = fract(look * 31.7), far = distance(aWay.xy, aWay.zw);
	bool animal = kind == ${PACK} || kind >= ${HERD}, busy = kind == ${WORKER} || kind >= ${HERD}, rides = kind == ${RIDER}, person = part < TRUNK, thing = part >= THING;
	bool strikes = kind == ${FELLER} || kind >= ${MASON} && kind <= ${DIGGER} && (far < 3.0 || aSince.y < 0.0), hauls = kind >= ${MASON} && kind <= ${DIGGER} && !strikes;
	above = -1.0;
	if (person ? animal || kind == ${CART} || kind == ${ARROW} : !thing && !animal && kind != ${CART} && !rides) return vec3(0.0);
	vec4 past = texture(uPast, uOrigin + aWay.xy / uBounds);
	if (!present(kind, own, past)) return vec3(0.0);
	// There and back again; those at work or grazing stop on the way.
	float turn = fract(uTime * (kind == ${BOAT} ? 1.3 : busy ? 0.35 : 1.0 + 0.4 * own) / (2.0 * far) + look), there = 1.0 - abs(2.0 * turn - 1.0), moving = 1.0;
	if (busy) {
		float leg = far / 2.5, on = fract(there * leg);
		moving = step(0.6, on);
		there = min(1.0, (floor(there * leg) + smoothstep(0.6, 1.0, on)) / leg);
	}
	vec2 way = normalize(aWay.zw - aWay.xy) * (turn < 0.5 ? 1.0 : -1.0), side = vec2(-way.y, way.x);
	vec2 at = uCorner + mix(aWay.xy, aWay.zw, there);
	float ground = mix(aWho.x, aWho.y, there);
	if (aSince.y < 0.0) (way = aWay.zw, side = vec2(-way.y, way.x), at = uCorner + aWay.xy, ground = aWho.x, there = 1.0, far = aSince.x);
	if (kind == ${GUARD}) (kind = ${SOLDIER}, look *= 0.9, ground = aWho.x + aWho.y * smoothstep(aSince.y, aSince.y + 0.04, grown(aSince.x, past)) * (5.0 * past.g < 3.9 ? 0.6 : 1.0) / uLift); // on a palisade or a wall (buildings.ts)
	if (strikes) {
		(there = 0.0, moving = 0.0, ground = aWho.x);
		if (aWho.y < 0.0) ground += max(-aWho.y * smoothstep(aSince.y, aSince.y + 0.04, grown(aSince.x, past)) - 1.0, 0.0) / uLift; // (buildings.ts)
		if (aSince.y >= 0.0) (way = normalize(aWay.zw - aWay.xy), side = vec2(-way.y, way.x), at = uCorner + aWay.xy);
		float done = kind == ${FELLER} ? felling(look, uTime) * 10.0 - 1.0 : 0.0;
		if (done > 0.1) (at += (2.5 + 6.0 * done) * way + 1.3 * side, way = -side, side = vec2(-way.y, way.x)); // along the trunk that lies there
	}
	if (kind == ${DANCER}) {
		// Round and round, but for those at the tables.
		moving = uSeason.y > 0.5 && uSeason.x < 0.5 ? 0.0 : 1.0;
		there = 1.1 * uTime / far;
		float c = cos(moving * there), s = sin(moving * there);
		vec2 out_ = mat2(c, s, -s, c) * (aWay.zw - aWay.xy);
		(at = uCorner + aWay.xy + out_, ground = mix(aWho.x, aWho.y, c), way = moving > 0.5 ? vec2(-out_.y, out_.x) / far : -out_ / far, side = vec2(-way.y, way.x));
	}
	vec4 seen = place(at, ground);
	if (vMpp > 0.9 || max(abs(seen.x), abs(seen.y)) > seen.w * 1.1 + 12.0) return vec3(0.0);
	float swing = moving * sin(there * far * (animal ? 4.0 : 4.6)), left = part % 2 == 0 ? 1.0 : -1.0;
	vec3 p = aPosition;
	n = aNormal.xyz;
	if (kind == ${ARROW}) {
		if (part > THING) return vec3(0.0);
		float thick = max(0.007, 0.09 * vMpp);
		p = vec3(0.4 * p.z * vec2(cos(aSince.z), sin(aSince.z)) + thick * p.x * vec2(-sin(aSince.z), cos(aSince.z)), thick * p.y).xzy;
		above = p.z + aSince.w;
		return vec3(at + p.x * way + p.y * side, ground + above / uLift);
	}
	bool fights = kind == ${SOLDIER} || rides, army = fights && aSince.y < 0.0, legs = part == 2 || part == 3;
	// A blow: the weapon goes up or back, and down or forward; or the shield goes up against one.
	float blow = army ? aSince.z : 0.0, covers = army ? aSince.w : 0.0, raise_ = smoothstep(0.0, 0.38, blow) * smoothstep(0.58, 0.45, blow), hit = smoothstep(0.45, 0.58, blow) * smoothstep(1.0, 0.72, blow);
	bool duels = army && (abs(aSince.y + 1.1) < 0.05 || blow > 0.0);
	int arms = weapon(look, 5.0 * past.g, rides);
	// How the arm that holds the weapon is bent, from the shoulder and from the elbow.
	vec2 holds = arms > 0 ? vec2(0.35, 1.15) + raise_ * vec2(2.2, -0.5) + hit * vec2(0.7, -0.95) : duels ? vec2(0.5, 1.0) + raise_ * vec2(-0.6, 0.1) + hit * vec2(0.9, -0.9) : vec2(0.25, 1.1);
	if (person) {
		float old = kind < 2 && own > 0.93 ? 1.0 : 0.0, child = kind < 2 && own < 0.3 ? 1.0 : 0.0, dress = fract(look * 41.3);
		if (part == CLOAK && (kind == ${WORKER} || kind == ${BOAT} || strikes || hauls || child > 0.5 || kind != ${PILGRIM} && fract(look * 19.7) > (rides ? 0.8 : 0.35))) return vec3(0.0);
		bool sits = rides || kind == ${BOAT};
		bool long_ = !fights && !sits && !strikes && !hauls && (dress < 0.45 || kind == ${PILGRIM});
		if (long_) swing *= 0.45;
		if (part == SKIRT && long_) (p.z = 1.02 - 1.8 * (1.02 - p.z), p.xy *= 1.0 + 0.15 * (1.0 - p.z)); // a long gown
		if (part == SKIRT) p.x *= 1.0 + (0.5 * abs(swing) + (sits ? 0.5 : 0.0)) * (1.0 - p.z);
		if (part == CLOAK) p.x -= (0.25 * moving + 0.08 * sin(3.0 * uTime + 40.0 * look + 3.0 * p.z)) * (1.45 - p.z) * 0.4;
		if (part == HAIR && kind == ${PILGRIM}) p = vec3(p.xy * (p.z < 1.68 ? 2.3 : 1.0), max(p.z, 1.69)); // a broad hat
		float leg = swing * left, low = max(0.0, 0.48 - p.z);
		if (part == 2 || part == 3) {
			if (sits) {
				float d = 0.95 - p.z;
				p = vec3(p.x + min(0.75 * d, 0.32), p.y * (1.0 + 3.0 * min(d, 0.45)), p.z + 0.2 * min(d, 0.45));
			} else {
				p.x += 0.42 * leg * (0.95 - p.z) - 0.7 * low * max(0.0, -leg) - 0.25 * low * moving;
				p.z += 0.35 * low * max(0.0, -leg);
			}
		}
		if (part == 4 || part == 5) {
			// From the shoulder, and on from the elbow; the head of a swinging axe is at the end of both arms.
			p.y -= 0.055 * left * smoothstep(1.26, 1.44, p.z); // round the shoulder
			float d = 1.42 - p.z, up = 0.45 * -leg, bend = 0.35;
			if (kind == ${WORKER}) (up += (1.0 - moving) * (0.5 + 0.35 * sin(2.6 * uTime + 50.0 * look + left)), bend += 0.5 * (1.0 - moving));
			else if (fights) (up = part == 4 ? holds.x : 0.45 + 0.55 * covers, bend = part == 4 ? holds.y : 1.15);
			else if (kind == ${BOAT}) (up = 0.25, bend = 1.1);
			else if (strikes) (up = 1.57 + axe(kind, look), bend = 0.0, p.y *= 1.0 - 1.2 * d);
			float upper = min(d, 0.28), lower = max(0.0, d - 0.28);
			p.x = p.x * cos(up) + sin(up) * upper + sin(up + bend) * lower;
			p.z = 1.42 + aPosition.x * sin(up) - cos(up) * upper - cos(up + bend) * lower;
		}
		float stoop = 0.3 * old + (kind == ${WORKER} ? 0.45 * (1.0 - moving) : kind == ${BOAT} ? 0.2 : kind == ${DIGGER} && strikes ? 0.3 : 0.0);
		if (part != 2 && part != 3 && part != SKIRT) (p.x += stoop * max(0.0, p.z - 0.9), p.z -= 0.35 * stoop * max(0.0, p.z - 0.9));
		if (part == 1 && n.x > 0.9 && abs(p.z - 1.62) < 0.01) p.x += 0.02; // the nose
		if (part == 1 || part == HAIR) p = (p - vec3(0.0, 0.0, 1.5)) * (1.0 + 0.3 * child) + vec3(0.0, 0.0, 1.5); // children's heads are large
		if (rides) p += vec3(-0.12, 0.0, 0.5);
		else if (kind == ${BOAT}) p += vec3(-1.0, 0.0, -0.55);
		else p.z += 0.03 * abs(swing);
	} else if (!thing) {
		if (rides) p = beast(3, 1.08, swing, 0.0, 0.3 * sin(2.0 * uTime + 60.0 * look), part, n);
		else if (kind == ${CART}) p = beast(own < 0.5 ? 2 : 3, 1.0, swing, 0.1, 0.0, part, n) + vec3(1.6, 0.0, 0.0);
		else {
			bool grazes = busy && moving == 0.0 && fract(look * 77.0 + floor(uTime / 9.0) * 0.37) < 0.7;
			p = beast(kind == ${PACK} ? 3 : (kind - ${HERD}) % 10, 0.8 + 0.25 * own, swing, grazes ? 1.0 : 0.0, sin(3.0 * uTime + 60.0 * look), part, n);
		}
	} else {
		int which = part - THING;
		float bears = step(0.9, look);
		vec3 round_ = p * inversesqrt(max(dot(p, p), 0.01));
		n = round_;
		if (kind == ${BOAT}) {
			// Two halves of a hull, a mast and its sail.
			if (which < 2) {
				float side = which == 0 ? 1.0 : -1.0, end = max(0.0, p.x * side);
				p = vec3(side * end * 2.7, p.y * mix(0.8, 0.1, end * end) * (p.z > 0.0 ? 1.0 : 0.6), mix(-0.3, 0.55 + 0.35 * end * end, 0.5 + 0.5 * p.z));
			} else p = 5.0 * past.g < 2.2 ? vec3(0.0) : which == 2 ? p * vec3(0.05, 0.05, 2.3) + vec3(0.3, 0.0, 2.3) : vec3(0.42 + 0.3 * (1.0 - p.y * p.y) + 0.03 * p.x, 1.4 * p.y, 3.1 + 1.2 * p.z);
		} else if (kind == ${CART}) {
			// The bed, the load on it, and two wheels.
			if (which == 0) p = p * vec3(1.2, p.z > 0.0 ? 0.68 : 0.6, 0.22) + vec3(-0.75, 0.0, 0.95);
			else if (which == 1) p = round_ * vec3(1.2, 0.72, own < 0.5 ? 0.85 : 0.55) + vec3(-0.75, 0.0, 1.1);
			else {
				float a = there * far / 0.6;
				p = vec3(turned(aNormal.xy, a) * (abs(p.z) < 0.99 || dot(p.xy, p.xy) > 0.0 ? 0.6 : 0.0), 0.05 * p.z).xzy + vec3(-0.8, which == 2 ? 0.78 : -0.78, 0.6);
			}
		} else if (kind == ${PACK}) {
			if (which > 0) return vec3(0.0);
			p = round_ * vec3(0.5, 0.56, 0.36) + vec3(-0.05, 0.0, 1.32);
			p.z -= 0.35 * p.y * p.y;
		} else if (kind == ${HERD + 4} || kind == ${WILD + 4}) {
			if (which > 0) return vec3(0.0);
			p = round_ * vec3(0.42, 0.22, 0.42) + vec3(-0.05, 0.0, 1.95);
			p *= 0.8 + 0.25 * own;
		} else if (fights && which < 3) {
			float up = rides ? 0.55 : 0.0;
			if (which == 1 && bears > 0.0) p = p * vec3(0.75, 0.02, 0.5) + vec3(-0.45, 0.27 + 0.18 * (1.0 - p.x) * sin(4.0 * uTime + 1.3 * p.z), 2.8 + up);
			else if (which == 1) {
				// A round shield with a boss, at their side or before them.
				vec2 disc = 0.42 * aNormal.xy * min(1.0, 9.0 * dot(p.xy, p.xy));
				float out_ = 0.05 * step(p.z, 0.0) * step(dot(p.xy, p.xy), 0.5) - 0.02 * p.z;
				p = duels ? vec3(0.4 + 0.16 * covers + out_, -0.2 + 0.1 * covers + disc.x, 1.12 + 0.24 * covers + up + disc.y) : vec3(disc.x, -0.42 - out_, 1.12 + up + disc.y);
			} else if (arms == 0) {
				// A pole and its point, upright or levelled.
				float half_ = 1.15 + 0.5 * bears, along = which == 0 ? half_ * p.z : half_ + 0.09 * (p.z + 1.0);
				vec2 thick = which == 0 ? vec2(0.014) : vec2(0.028, 0.008) * (1.0 - p.z) * 0.5;
				p = duels && bears == 0.0 ? vec3(along + 0.6 - 0.35 * raise_ + 0.75 * hit, thick.y * p.y + 0.27, thick.x * p.x + 1.28 - 0.06 * along + up) : vec3(thick.x * p.x + 0.32, thick.y * p.y + 0.27, along + 1.35 + 0.5 * bears + up);
			} else {
				// A sword and its guard, or an axe and its head, on from the hand.
				float bent = holds.x + holds.y, turn_ = bent + 1.2 - 0.2 * raise_ - 0.9 * hit;
				vec2 hand = vec2(0.0, 1.42) + 0.28 * vec2(sin(holds.x), -cos(holds.x)) + 0.36 * vec2(sin(bent), -cos(bent)), on = vec2(sin(turn_), -cos(turn_));
				vec2 q = arms == 1 ? (which == 0 ? vec2(0.375 + 0.475 * p.z, 0.028 * p.x * (p.z > 0.9 ? 0.2 : 1.0)) : vec2(0.06 + 0.015 * p.z, 0.1 * p.x)) : which == 0 ? vec2(0.25 + 0.4 * p.z, 0.016 * p.x) : vec2(0.56 + 0.05 * p.z * (1.4 + p.x), 0.08 * p.x - 0.07);
				p = vec3(hand + q.x * on - q.y * vec2(-on.y, on.x), 0.25 + (which == 0 && arms == 1 ? 0.006 : 0.016) * p.y).xzy + vec3(0.0, 0.0, up);
			}
		} else if (strikes && which < 2) {
			float a = axe(kind, look), long_ = kind == ${FELLER} || kind == ${DIGGER} ? 0.4 : 0.15;
			vec2 bar = which == 0 ? vec2(0.45 + long_ + long_ * p.z, 0.02 * p.x) : vec2(0.4 + 2.0 * long_ + 0.05 * p.z, kind == ${FELLER} ? -0.1 + 0.11 * p.x : (kind == ${DIGGER} ? 0.36 : 0.09) * p.x);
			p = vec3(bar.x * cos(a) - bar.y * sin(a), 0.02 * p.y, 1.4 + bar.x * sin(a) + bar.y * cos(a));
		} else if (which == 0 && (kind < 2 && own > 0.93 || kind == ${PILGRIM})) p = p * vec3(0.018, 0.018, kind == ${PILGRIM} ? 0.8 : 0.5) + vec3(0.4 - 0.08 * p.z, 0.24, kind == ${PILGRIM} ? 0.8 : 0.5); // a stick
		else if (which == 0 && (kind < 2 && own > 0.72 && own < 0.8 || hauls && turn < 0.5)) p = round_ * vec3(0.17, 0.2, 0.26) + vec3(-0.26, 0.0, 1.2); // a load on the back
		else return vec3(0.0);
	}
	if (duels && !rides) {
		// Feet apart, the weight behind a blow, and back from one.
		if (legs) p.x += (part == 3 ? 0.22 : -0.22) * max(0.0, 0.95 - p.z);
		else (p.x += (0.12 - 0.2 * raise_ + 0.45 * hit - 0.25 * covers) * max(0.0, p.z - 0.9), p.z -= 0.06);
		p.x += (0.35 * hit - 0.12 * covers) * smoothstep(0.0, 0.9, p.z);
	}
	if (person || !animal && kind != ${CART} && kind != ${BOAT}) {
		p *= clamp(2.4 * vMpp, 1.0, 1.6); // a little larger from afar
		if (!fights && kind != ${BOAT}) {
			p *= own < 0.3 && !strikes && !hauls ? 0.5 + 1.3 * own : 0.92 + 0.12 * fract(look * 9.1); // children too, of 3 to 14
			if (!strikes) p.y += 0.6; // each keeps to their side
		}
	} else if (kind == ${CART}) p.y += 0.9;
	if (kind == ${BOAT}) p.z += 0.07 * sin(1.3 * uTime + 40.0 * look);
	if (aSince.y < -1.2 && aSince.y > -1.5) {
		// Down on their back, or on one side or the other, slowly at first.
		float fell = min(1.0, (-1.2 - aSince.y) / 0.2), turn = (own < 0.25 ? -1.0 : 1.0) * fell * fell * 1.5, c = cos(turn), s = sin(turn);
		if (own > 0.5) (p.xz = vec2(p.x * c - p.z * s, p.z * c + p.x * s + 0.15 * s), n.xz = vec2(n.x * c - n.z * s, n.z * c + n.x * s));
		else {
			p = vec3(p.x, p.y * c + p.z * s, p.z * c - p.y * s + 0.2 * abs(s));
			n = vec3(n.x, n.y * c + n.z * s, n.z * c - n.y * s);
		}
	}
	above = p.z;
	n = vec3(n.x * way + n.y * side, n.z);
	return vec3(at + p.x * way + p.y * side, ground + p.z / uLift);
}
`;

const vertex = /* glsl */ `${common}
uniform vec3 uBanner; // the colour of an army's realm
uniform vec3 uDyes[2]; // those of the people here (customs.ts)
out vec2 vCloth; // where on a banner, -1 to 1, on a hem 20 on, or 9
out vec3 vColour;
out vec3 vNormal;
out vec3 vAt;    // where on the body, metres
out vec3 vPlace; // and in the view
flat out int vStuff; // 0 plain, 1 cloth, 2 wool, 3 a pied hide, 4 with corners, 5 a face
flat out float vLook;
flat out vec2 vLight;
const vec3 DARK[${SPECIES.length}] = vec3[](${SPECIES.map((s) => s[7]).join(', ')}), PALE[${SPECIES.length}] = vec3[](${SPECIES.map((s) => s[8]).join(', ')});
void main() {
	float above;
	vec3 at = body(vNormal, above);
	if (above == -1.0) { gl_Position = vec4(0.0); return; }
	int kind = int(aWho.z + 0.5), part = int(aNormal.w + 0.5), which = part - THING;
	vec3 p = aPosition;
	float look = aWho.w, dye = fract(look * 13.3), own = fract(look * 57.1), age = fract(look * 31.7);
	float craft = 5.0 * texture(uPast, uOrigin + aWay.xy / uBounds).g;
	vec3 wood = vec3(0.33, 0.24, 0.16), banner = uBanner;
	if (kind == ${GUARD}) (kind = ${SOLDIER}, look *= 0.9, banner = uDyes[0]);
	bool fights = kind == ${SOLDIER} || kind == ${RIDER}, beast = part >= TRUNK && which < 0;
	vStuff = which >= 0 ? 4 : 0;
	vCloth = vec2(9.0);
	vAt = p;
	vLook = look;
	if (beast) {
		int species = kind == ${CART} && age < 0.5 ? 2 : fights || kind == ${PACK} || kind == ${CART} ? 3 : (kind - ${HERD}) % 10;
		vColour = mix(DARK[species], PALE[species], species == 0 ? 0.3 + 0.7 * sqrt(own) : own);
		vStuff = species == 0 && part == TRUNK ? 2 : species < 3 && species > 0 && fract(look * 71.0) < 0.5 ? 3 : 0;
		if (species == 0 && part != TRUNK) vColour *= own < 0.3 ? 0.3 : 0.8;
		if (part > NECK && part < TAIL) vColour *= mix(species == 3 ? 0.35 : 0.65, 0.9, smoothstep(0.2, 0.6, p.z)); // darker down the legs
		if (part == HORN) vColour = HORNS[species].y > 0.08 ? vec3(0.5, 0.44, 0.35) : 0.8 * vColour;
		if (part == TAIL && species == 3) vColour *= 0.4;
		if (part == NECK) vColour *= mix(1.0, 0.6, smoothstep(0.62, 0.7, p.x)); // the muzzle
		if (part == TRUNK && species > 4) vColour = mix(1.35 * vColour, vColour, smoothstep(0.6, 0.72, p.z)); // a pale belly
		if (kind == ${RIDER} && part == TRUNK && own < 0.4 && craft > 3.5) vColour = 0.8 * banner; // a cloth over the horse
	} else if (kind == ${CART}) (vColour = which == 1 ? (age < 0.5 ? vec3(0.6, 0.5, 0.28) : vec3(0.72, 0.67, 0.55)) : wood, vStuff = which == 1 ? 1 : 4, vCloth = which > 1 ? 40.0 + aNormal.xy * step(0.01, dot(p.xy, p.xy)) : vCloth); // hay, or a cloth over it
	else if (kind == ${PACK}) (vColour = vec3(0.62, 0.54, 0.4), vStuff = 1);
	else if (kind >= ${HERD}) (vColour = mix(DARK[4], PALE[4], own), vStuff = 0);
	else if (fights && which >= 0) (vColour = which == 1 ? banner : which == 2 || weapon(look, craft, kind == ${RIDER}) == 1 ? vec3(0.6, 0.62, 0.65) : 1.25 * wood, vCloth = which != 1 ? vCloth : look > 0.9 ? p.xz : 80.0 + 10.0 * vec2(floor(4.0 * dye), 0.0) + aNormal.xy * step(0.01, dot(p.xy, p.xy)));
	else if (kind == ${BOAT} && which >= 0) vColour = which < 3 ? 1.1 * wood : mix(vec3(0.84, 0.8, 0.7), vec3(0.62, 0.3, 0.22), step(0.75, dye));
	else if (which >= 0) vColour = kind >= ${FELLER} && kind <= ${DIGGER} && which == 1 ? vec3(0.45) : kind >= ${MASON} && kind <= ${DIGGER} || age > 0.72 && age < 0.8 && kind < 2 ? vec3(0.5, 0.4, 0.26) : 1.25 * wood;
	else {
		// Wool as it grows, and what their dyes make of it; wanderers wear hides. Men at arms wear leather or mail, under their realm's colours.
		vec3 skin = mix(vec3(0.36, 0.22, 0.15), vec3(0.72, 0.5, 0.38), own), leather = vec3(0.2, 0.14, 0.1);
		vec3 wool = mix(vec3(0.34, 0.27, 0.2), vec3(0.66, 0.6, 0.5), own), iron = craft < 2.4 ? vec3(0.42, 0.3, 0.2) : vec3(0.42, 0.43, 0.46);
		vec3 cloth = craft < 0.9 ? 0.8 * wool * vec3(1.1, 0.95, 0.8) : dye < 0.45 ? wool : mix(wool, uDyes[dye < 0.85 ? 0 : 1], 0.6 + 0.4 * own);
		vec3 hair = kind < 2 && age > 0.93 ? vec3(0.7) : mix(vec3(0.09, 0.06, 0.045), vec3(0.45, 0.31, 0.17), pow(fract(look * 23.0), 2.0));
		if (kind == ${PILGRIM}) cloth = 0.85 * wool; // grey and brown
		vStuff = 1;
		vColour = cloth;
		if (part == 1) (vColour = p.z < 1.6 && p.x > 0.04 && age > 0.4 && fract(look * 41.3) > 0.55 ? hair : skin, vStuff = 5); // a beard
		else if (part == HAIR) (vColour = kind == ${PILGRIM} ? 0.6 * wool : fights ? iron : dye > 0.6 ? 0.8 * cloth : hair, vStuff = 0);
		else if (part == 2 || part == 3) vColour = p.z < 0.12 ? leather : craft < 0.9 ? skin : mix(vec3(0.3, 0.24, 0.18), wool, 0.3);
		else if (part == CLOAK) vColour = fights ? 0.85 * banner : craft < 0.9 ? 0.6 * wool : mix(0.55 * wool, uDyes[1], 0.4 * own);
		else if (fights) vColour = part > 3 && part < 6 || dye > 0.4 ? iron : 0.8 * banner;
		if ((part == 4 || part == 5) && p.z < 0.9) (vColour = skin, vStuff = 0);
		if (part == 0 && p.z < 1.0) vColour = leather; // a belt
		if (part == SKIRT && craft > 0.9 && !fights && kind != ${PILGRIM} && dye > 0.2) vCloth = vec2(20.0 + 2.0 * atan(p.y, p.x + 0.001), (p.z - 0.5) * 8.0 - 1.0);
	}
	vPlace = vec3(at.xy, at.z * uLift);
	vLight = aSince.y < 0.0 ? vec2(1.0) : aSince.zw;
	gl_Position = lifted(place(at.xy, at.z), kind == ${BOAT} ? 2.0 * uLift : 0.0); // boats above the sea, itself lifted off its bed
}
`;

const fragment = /* glsl */ `
precision highp float;
in vec3 vColour;
in vec3 vNormal;
in vec2 vCloth;
in vec3 vAt;
in vec3 vPlace;
flat in int vStuff;
flat in float vLook;
flat in vec2 vLight;
uniform float uMpp;
uniform vec3 uOther, uMetal; // the banner's other colour, and that of its sign
uniform int uParted, uMotif;
uniform vec3 uDyes[2];
out vec4 outColour;
${lightLibrary}
${airLibrary}
void main() {
	vec3 n = normalize(vNormal);
	vec3 c = vColour;
	if (vStuff == 4) {
		// The way the surface faces, from the surface itself: east, south and up, towards the eye.
		n = normalize(cross(dFdx(vPlace), dFdy(vPlace)));
		if (dot(n, vView) < 0.0) n = -n;
	}
	float near = smoothstep(0.09, 0.03, uMpp);
	if (vStuff == 1) {
		// Folds that hang from the belt, deeper the further down.
		float turn = atan(vAt.y, vAt.x), deep = near * (0.18 + 0.7 * clamp(1.05 - vAt.z, 0.0, 0.7));
		float a = 7.0 * turn + 2.2 * sin(2.6 * vAt.z + 40.0 * vLook), b = 12.0 * turn + 1.7 * sin(4.0 * vAt.z + 90.0 * vLook);
		n = normalize(n + deep * (cos(a) + 0.6 * cos(b)) * vec3(-n.y, n.x, 0.0));
		c *= 1.0 + 0.3 * deep * (sin(a) + 0.6 * sin(b));
	} else if (vStuff == 5 && vAt.x > 0.03 && uMpp < 0.02) {
		// Eyes under their brows, the shade beside and below the nose, and lips.
		vec2 q = vec2(abs(vAt.y), vAt.z);
		float soft = max(uMpp, 0.002);
		vec3 bare = c;
		float eye = length((q - vec2(0.03, 1.652)) / vec2(0.0125, 0.0055)), brow = length((q - vec2(0.034, 1.674)) / vec2(0.016, 0.004));
		c *= 1.0 - 0.3 * smoothstep(0.03, 0.0, length((q - vec2(0.026, 1.66)) * vec2(0.8, 1.0)));
		c *= 1.0 - 0.3 * smoothstep(0.016, 0.0, length(q - vec2(0.006, 1.603)));
		c = mix(c, vec3(0.6, 0.56, 0.52), smoothstep(1.0 + soft / 0.0055, 1.0, eye));
		c = mix(c, vec3(0.08, 0.05, 0.04), smoothstep(0.006 + soft, 0.006, length((q - vec2(0.03, 1.653)) * vec2(1.0, 0.95))));
		c = mix(c, 0.4 * c, 0.6 * smoothstep(1.0 + soft / 0.004, 1.0, brow));
		c = mix(c, c * vec3(0.85, 0.5, 0.48), smoothstep(1.0 + soft / 0.005, 1.0, length((q - vec2(0.0, 1.579)) / vec2(0.02, 0.005))));
		c = mix(bare, c, smoothstep(0.02, 0.006, uMpp));
	} else if (vStuff == 2) c *= 1.0 + 0.3 * near * (sin(70.0 * vAt.x + 4.0 * sin(31.0 * vAt.z)) * sin(60.0 * vAt.y + 3.0 * sin(47.0 * vAt.x)) - 0.2);
	else if (vStuff == 3 && sin(9.0 * vAt.x + 2.0 * sin(5.0 * vAt.z)) + sin(7.0 * vAt.z + 3.0 * sin(6.0 * vAt.x + vAt.y * 8.0)) > 0.4) c = vec3(0.78, 0.74, 0.66);
	if (vCloth.x < 2.0) {
		// Parted as the arms are (arms.ts), with the sign as a lozenge, for a cloth is small.
		vec2 q = vCloth;
		if (uParted == 1 && q.x > 0.0 || uParted == 2 && q.y < 0.0 || uParted == 3 && q.y < -q.x || uParted == 4 && q.y > 0.5 || uParted == 5 && abs(abs(q.x) - 0.4) < 0.2) c = uOther;
		if (abs(q.x) * 1.5 + abs(q.y) < 0.62) c = uMetal;
	}
	if (vCloth.x > 70.0) {
		// A shield: plain, halved, quartered or with a band across in the colours of their arms; bound at the rim, an iron boss in the middle.
		int painted = int((vCloth.x - 75.0) / 10.0);
		vec2 q = vCloth - vec2(80.0 + 10.0 * float(painted), 80.0);
		float r = length(q);
		if (painted == 1 && q.x > 0.0 || painted == 2 && q.x * q.y > 0.0) c = uOther;
		if (painted == 3 && abs(q.x + q.y) < 0.35) c = uMetal;
		c *= 1.0 - 0.2 * near * step(0.9, fract(4.0 * q.x));
		c = r > 0.88 ? vec3(0.25, 0.18, 0.12) : r < 0.25 ? vec3(0.45) : c;
	} else if (vCloth.x > 30.0) {
		// A wheel: its rim, its hub, and spokes with nothing between.
		vec2 q = vCloth - 40.0;
		float r = length(q);
		if (r < 0.75 && r > 0.2 && abs(fract(atan(q.y, q.x) * 1.2732) - 0.5) > 0.12 / r && uMpp < 0.12) discard;
	} else if (vCloth.x > 15.0) {
		// Their pattern along the hem.
		float run = abs(fract(2.0 * vCloth.x) - 0.5) * 2.0, up = vCloth.y + 1.0;
		if (up < 1.0 && (uMotif == 0 ? abs(up - 0.5) < 0.25 : uMotif % 2 == 1 ? abs(up - run) < 0.3 : length(vec2(run, 2.0 * up - 1.0)) < 0.65)) c = mix(uDyes[1], vec3(0.85, 0.8, 0.68), 0.35);
	}
	outColour = vec4(air(shown(lit(c, daylight(dot(n, SUN), n.z, vLight.x, vLight.y), vec3(0.0))), uMpp), unsunned(dot(n, SUN), n.z, vLight.x, vLight.y));
}
`;

const shadowVertex = /* glsl */ `${common}
void main() {
	vec3 n;
	float above;
	vec3 at = body(n, above);
	if (above == -1.0 || int(aWho.z + 0.5) == ${BOAT}) { gl_Position = vec4(0.0); return; }
	gl_Position = lifted(place(at.xy + 1.01 * above, at.z - (above - 0.05) / uLift), 1.0);
	gl_Position.z += (1.0 + aNormal.w) * 2e-6 * gl_Position.w; // the first part drawn shades the ground, not the next as well
}
`;

const shadowFragment = /* glsl */ `
precision highp float;
out vec4 outColour;
void main() { outColour = vec4(0.02, 0.03, 0.06, 1.0) * 0.3; }
`;

/** A ring of a limb: how far ahead and up its middle is, and half its thickness from front to back and from side to side. */
type Ring = [ahead: number, up: number, deep: number, wide: number];

/** A person of 1.77 m and a beast, in lengths and heights of its kind: each part as rings from one end to the other, and how far to the left it is. */
const parts: [rings: Ring[], left?: number][] = (() => {
	const leg: Ring[] = [
		[0, 0.96, 0.085, 0.08],
		[0.015, 0.68, 0.075, 0.07],
		[0.005, 0.47, 0.052, 0.05],
		[-0.02, 0.31, 0.055, 0.05],
		[0.01, 0.08, 0.042, 0.038],
		[0.16, 0.03, 0.03, 0.04]
	];
	const arm: Ring[] = [
		[0, 1.44, 0.035, 0.04],
		[0, 1.36, 0.066, 0.064],
		[-0.01, 1.14, 0.056, 0.052],
		[0.01, 0.94, 0.054, 0.05],
		[0.02, 0.87, 0.028, 0.022],
		[0.03, 0.78, 0.022, 0.014]
	];
	const fore: Ring[] = [
		[0.24, 0.7, 0.05, 0.035],
		[0.25, 0.5, 0.034, 0.028],
		[0.25, 0.36, 0.022, 0.022],
		[0.25, 0.2, 0.016, 0.016],
		[0.255, 0.07, 0.018, 0.018],
		[0.27, 0, 0.026, 0.024]
	];
	const hind: Ring[] = [
		[-0.25, 0.8, 0.09, 0.05],
		[-0.23, 0.55, 0.066, 0.042],
		[-0.285, 0.38, 0.03, 0.026],
		[-0.31, 0.24, 0.018, 0.018],
		[-0.29, 0.08, 0.018, 0.018],
		[-0.275, 0, 0.026, 0.024]
	];
	return [
		[
			[
				[0, 0.92, 0.12, 0.162],
				[0, 1.03, 0.108, 0.15],
				[0.005, 1.2, 0.125, 0.18],
				[0, 1.35, 0.12, 0.205],
				[-0.01, 1.435, 0.085, 0.165],
				[0, 1.52, 0.05, 0.05]
			]
		],
		[
			[
				[0.01, 1.47, 0.045, 0.045],
				[0.02, 1.55, 0.065, 0.055],
				[0.015, 1.62, 0.09, 0.07],
				[0.005, 1.69, 0.095, 0.075],
				[0, 1.74, 0.075, 0.062],
				[0, 1.77, 0.03, 0.03]
			]
		],
		[leg, 0.09],
		[leg, -0.09],
		[arm, 0.21],
		[arm, -0.21],
		[
			[
				[0, 1.03, 0.105, 0.145],
				[0, 0.95, 0.135, 0.175],
				[0, 0.85, 0.15, 0.19],
				[0, 0.72, 0.165, 0.2],
				[0, 0.6, 0.185, 0.215],
				[0, 0.5, 0.2, 0.23]
			]
		],
		[
			[
				[-0.045, 1.5, 0.05, 0.065],
				[-0.035, 1.58, 0.075, 0.08],
				[-0.022, 1.66, 0.094, 0.086],
				[-0.01, 1.73, 0.1, 0.082],
				[-0.005, 1.78, 0.07, 0.06],
				[0, 1.795, 0.02, 0.02]
			]
		],
		[
			[
				[-0.02, 1.47, 0.08, 0.13],
				[-0.05, 1.38, 0.1, 0.21],
				[-0.09, 1.15, 0.08, 0.22],
				[-0.12, 0.9, 0.08, 0.24],
				[-0.15, 0.65, 0.08, 0.26],
				[-0.18, 0.42, 0.08, 0.28]
			]
		],
		[
			[
				[-0.38, 0.8, 0.05, 0.03],
				[-0.32, 0.81, 0.16, 0.1],
				[-0.15, 0.78, 0.19, 0.122],
				[0.05, 0.75, 0.205, 0.125],
				[0.23, 0.78, 0.2, 0.105],
				[0.35, 0.82, 0.08, 0.05]
			]
		],
		[
			[
				[0.2, 0.84, 0.11, 0.07],
				[0.34, 1.01, 0.075, 0.042],
				[0.45, 1.17, 0.055, 0.036],
				[0.55, 1.13, 0.07, 0.042],
				[0.65, 1, 0.045, 0.03],
				[0.7, 0.92, 0.028, 0.024]
			]
		],
		[fore, 0.07],
		[fore, -0.07],
		[hind, 0.075],
		[hind, -0.075],
		[
			[
				[-0.36, 0.88, 0.02, 0.014],
				[-0.4, 0.84, 0.02, 0.015],
				[-0.42, 0.72, 0.02, 0.016],
				[-0.42, 0.6, 0.022, 0.018],
				[-0.42, 0.48, 0.02, 0.016],
				[-0.42, 0.4, 0.008, 0.008]
			]
		]
	];
})();

/** The ring at `r` of a part, on the smooth line through those around it. */
function ringAt(all: Ring[], r: number): Ring {
	const k = Math.min(4, Math.max(0, Math.floor(r)));
	const t = Math.min(5, Math.max(0, r)) - k;
	const [a, b, c, d] = [k - 1, k, k + 1, k + 2].map((i) => all[Math.min(5, Math.max(0, i))]);
	return b.map(
		(v, i) =>
			v +
			(t / 2) *
				(c[i] -
					a[i] +
					t * (2 * a[i] - 5 * v + 4 * c[i] - d[i] + t * (3 * (v - c[i]) + d[i] - a[i])))
	) as Ring;
}

/** Bodies of so many sides, with these of each part's rings; if `fine`, all but the limbs of people with twice as many rings. */
function bodies(sides: number, rings: number[], fine = false) {
	const position: number[] = [];
	const normal: number[] = [];
	const index: number[] = [];
	const last = rings.length - 1;
	/** The turns of the corners of a part's ring k, tied to those of the ring before. */
	const ring = (k: number, round = sides) => {
		for (let s = 0; s < round && k; s++) {
			const [here, next] = [position.length / 3 + s, position.length / 3 + ((s + 1) % round)];
			index.push(here - round, next - round, here, next - round, next, here);
		}
		return Array.from(
			{ length: round },
			(_, s) => ((s + (round < 5 ? 0.5 : 0)) / round) * 2 * Math.PI
		);
	};
	parts.forEach(([all, left = 0], part) => {
		const finer = fine && (part < 2 || (part > 5 && part < 9));
		(finer ? Array.from({ length: 11 }, (_, k) => k / 2) : rings).forEach((r, k) => {
			const turns = ring(k, finer ? 12 : all[2][2] < 0.08 ? (sides >> 1) + 1 : sides); // legs, arms and tails are slim
			const [ahead, up, deep, wide] = ringAt(all, r);
			const [from, to] = [ringAt(all, r - 1), ringAt(all, r + 1)];
			// Along the limb, and away from it to the front.
			const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
			const [x, z] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
			const widens = (to[2] + to[3] - from[2] - from[3]) / 2 / long;
			for (const a of turns) {
				const [c, s] = [Math.cos(a), Math.sin(a)];
				position.push(ahead + z * deep * c, left + wide * s, up - x * deep * c);
				const size = Math.hypot(c / deep, s / wide);
				const [out, side] = [c / deep / size, s / wide / size];
				const n = [z * out - widens * x, side, -x * out - widens * z];
				normal.push(...n.map((v) => v / Math.hypot(...n)), part);
			}
		});
	});
	// Horns or ears, from the tip of one to that of the other; then four things with corners, whose normals say where they are on a wheel.
	rings.forEach((_, k) => {
		const turns = ring(k, 4);
		const t = (2 * k) / last - 1;
		for (const a of turns) {
			const thick = 0.022 * (1.15 - Math.abs(t));
			position.push(thick * Math.cos(a), t, 1.4 * thick * Math.sin(a));
			normal.push(Math.cos(a), 0, Math.sin(a), parts.length);
		}
	});
	const long = Math.max(4, rings.length);
	for (let thing = 1; thing < 5; thing++)
		for (let k = 0; k < long; k++)
			for (const a of ring(k, Math.max(4, sides))) {
				const [c, s] = [Math.cos(a), Math.sin(a)];
				const square = k % (long - 1) ? 1 / Math.max(Math.abs(c), Math.abs(s)) : 0;
				position.push(
					c * square,
					s * square,
					Math.min(1, Math.max(-1, (2 * (k - 1)) / (long - 3) - 1))
				);
				normal.push(c, s, 0, parts.length + thing);
			}
	return { position, normal, index };
}

/** Bodies right before the eye, near by, further off, and far off and for shadows. */
const SHAPES = [
	bodies(8, [0, 1, 2, 3, 4, 5], true),
	bodies(8, [0, 1, 2, 3, 4, 5]),
	bodies(4, [0, 1, 4, 5]),
	bodies(3, [0, 2, 5])
];

/** The people and animals of a tile. */
export type Life = ReturnType<typeof lifeMeshes>;

/** A colour as the shaders take it. */
export const colour = (hex: number): number[] => new Color().setHex(hex, '').toArray();

/** A tile's people and animals and their shadows, from populate's output. */
export function lifeMeshes(shared: Shared, life: Float32Array) {
	const buffer = new InstancedInterleavedBuffer(life, LIFE_STRIDE);
	const [finest, fine, plain, flat] = SHAPES.map(({ position, normal, index }) => {
		const geometry = new InstancedBufferGeometry();
		geometry.setAttribute('aPosition', new Float32BufferAttribute(position, 3));
		geometry.setAttribute('aNormal', new Float32BufferAttribute(normal, 4));
		['aWay', 'aWho', 'aSince'].forEach((name, k) =>
			geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, 4 * k))
		);
		geometry.setIndex(index);
		geometry.instanceCount = life.length / LIFE_STRIDE;
		return geometry;
	});
	const uniforms = {
		...shared,
		uCorner: { value: [0, 0] },
		uOrigin: { value: [0, 0] },
		uBanner: { value: [0, 0, 0] },
		uOther: { value: [0, 0, 0] },
		uMetal: { value: [0, 0, 0] },
		uParted: { value: 0 }
	};
	const meshes = [
		new Mesh(fine, material(vertex, fragment, uniforms, { side: 2 })),
		new Mesh(
			flat,
			material(shadowVertex, shadowFragment, uniforms, {
				transparent: true,
				premultipliedAlpha: true // and only one side of a body
			})
		)
	];
	meshes[0].onBeforeRender = () => {
		const mpp = shared.uMpp.value;
		meshes[0].geometry =
			mpp < FINE ? finest : mpp < ROUND ? fine : mpp < 2.5 * ROUND ? plain : flat; // from the next frame on
	};
	const all = life.slice();
	let told = '';
	const group = new Group();
	meshes.forEach((mesh, k) => {
		mesh.renderOrder = k ? 3 : 2.5; // after the water, for boats to lie on it
		mesh.frustumCulled = false;
		group.add(mesh);
	});
	return {
		group,
		uniforms,
		buffer,
		/** Leaves out all who are not out now. */
		gather() {
			const { uNight, uYear, uSeason, uHere, uWalled } = shared;
			const now = [
				uNight.value.toFixed(2),
				Math.floor(uYear.value / 10),
				...uSeason.value,
				uHere.value[3],
				uWalled.value
			].join();
			if (now === told) return;
			told = now;
			let out = 0;
			for (let k = 0; k < all.length; k += LIFE_STRIDE)
				if (abroad(all[k + 6], all[k + 7], shared, all[k + 9]))
					life.set(all.subarray(k, k + LIFE_STRIDE), LIFE_STRIDE * out++);
			buffer.needsUpdate = true;
			for (const shape of [finest, fine, plain, flat]) shape.instanceCount = out;
		},
		/** Puts an army under a realm's colours. */
		dress({ field, other, metal, parted }: Arms) {
			uniforms.uBanner.value = colour(field);
			uniforms.uOther.value = colour(other);
			uniforms.uMetal.value = colour(metal);
			uniforms.uParted.value = parted;
		},
		destroy: () => {
			for (const shape of [finest, fine, plain, flat]) shape.dispose();
			for (const mesh of meshes) mesh.material.dispose();
		}
	};
}
