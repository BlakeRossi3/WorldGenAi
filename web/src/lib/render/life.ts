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
 * People, their herds and boats, and wild animals (TIME-050, D-071): one instance each, ten boxes that the shader makes into a
 * body, walking to and fro between two spots. Which of them are there depends on the year (past.ts) and the hour.
 */

/** Floats a creature in populate's output. */
export const LIFE_STRIDE = 12;

/** What they are: people on their way and at work, boats, pack horses, carts, soldiers on foot and on horseback, those who keep a feast, those at a fair, pilgrims, those who watch from a wall, woodcutters; from HERD on tame animals, from WILD on wild ones, both plus a place in SPECIES. */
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
	HERD,
	WILD
] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 20, 30];

/** Animals: how long and high they are, metres, and the darkest and the palest of them. */
const SPECIES = [
	[1.2, 0.85, 'vec3(0.62, 0.58, 0.5)', 'vec3(0.86, 0.83, 0.76)'], // sheep
	[1.2, 0.8, 'vec3(0.28, 0.21, 0.16)', 'vec3(0.8, 0.76, 0.68)'], // goats
	[2.2, 1.35, 'vec3(0.25, 0.17, 0.12)', 'vec3(0.7, 0.52, 0.38)'], // cattle
	[2.2, 1.5, 'vec3(0.2, 0.14, 0.1)', 'vec3(0.55, 0.42, 0.3)'], // horses
	[2.7, 2, 'vec3(0.55, 0.42, 0.28)', 'vec3(0.74, 0.6, 0.42)'], // camels
	[1.8, 1.15, 'vec3(0.36, 0.3, 0.25)', 'vec3(0.66, 0.62, 0.56)'], // reindeer
	[1.7, 1.15, 'vec3(0.4, 0.27, 0.17)', 'vec3(0.56, 0.4, 0.26)'], // deer
	[1.4, 0.95, 'vec3(0.6, 0.45, 0.28)', 'vec3(0.76, 0.62, 0.42)'] // antelopes
] as const;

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
		if ((kind > 1 && kind !== 5) || random() > (kind ? 0.7 : 0.4)) continue;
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
	// By the trees that fall next (trees.ts), those who fell them.
	for (let k = 0; k < trees.length; k += TREE_STRIDE) {
		const [rank, clears, felled] = trees.subarray(k + 16, k + 19);
		if (clears < 1.5 || felled < 0 || rank > 250 || trees[k + 4] > 7 || random() > 0.15) continue;
		const [turn, at] = [2 * Math.PI * random(), [trees[k], trees[k + 1]]];
		const by = [at[0] + 1.5 * Math.cos(turn), at[1] + 1.5 * Math.sin(turn)];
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

const common = /* glsl */ `
precision highp float;
precision highp int;
in vec3 aPosition; // corner of a box, -1 to 1
in vec4 aNormal;   // its side's, and which of the ten boxes it is
in vec4 aWay;      // from one spot to the other, metres from the tile's corner; in an army (army.ts), where they are and which way they go
in vec4 aWho;      // height of the ground there and there; what they are, look
in vec4 aSince;    // rank of their place and how far that must have grown (in an army, metres walked, and -1; -1.1 if they fight, -1.2 to -1.4 as they fall, -2 if not there); shares of the sun and the sky
uniform vec2 uCorner; // the tile's corner, metres from the point looked at
uniform vec2 uOrigin; // the same as shares of the map
uniform vec2 uBounds; // width and height of the map, metres
uniform float uTime;
uniform float uNight;
uniform float uWalled;
uniform vec2 uSeason; // see seasons.ts
${placeLibrary}
${pastLibrary}
const vec2 SIZES[${SPECIES.length}] = vec2[](${SPECIES.map(([l, h]) => `vec2(${l.toFixed(2)}, ${h.toFixed(2)})`).join(', ')});
bool present(int kind, float own, vec4 past) {
	float craft = 5.0 * past.g;
	if (aSince.y < 0.0) return aSince.y > -1.5;
	if (kind >= ${WILD}) return past.r < 0.3 * aSince.y; // hunted, and driven off by the fields
	if (kind == ${BOAT}) return past.r > 0.04 + 0.4 * own && craft > 0.9;
	if (kind == ${DANCER}) return craft > 0.9 && grown(aSince.x, past) > aSince.y && (uSeason.y == 0.0 || uSeason.x > 0.5 ? uNight > 0.3 : uNight < 0.6);
	if (kind == ${BUYER}) return craft > ${FAIRS.toFixed(1)} && grown(aSince.x, past) > aSince.y && uSeason.y > 0.5 && uSeason.x < 0.5 && uNight < 0.6;
	if (kind == ${GUARD}) return uWalled > 0.5 && craft > 2.6 && own < (uHere.w > 1.5 ? 1.0 : 0.1) && grown(aSince.x, past) > aSince.y; // a few on watch, all in a siege
	if (kind == ${FELLER}) return uNight < 0.35 && craft > 0.9 && grown(aSince.x, past) > 0.3 && past.b > aSince.y && fract(aWho.w * 91.7 + floor(uYear / 10.0) * 0.0309) > 0.97;
	if (kind == ${PILGRIM}) return uNight < 0.35 && uHere.w < 1.5 && own < uHere.w && grown(aSince.x, past) > aSince.y; // near a holy place
	if (kind < 2 && uNight > 0.35 + 0.5 * own) return false; // gone home
	if (kind < 2 && aSince.y < 0.36 && camped(aSince.x, past)) return true;
	return grown(aSince.x, past) > aSince.y && (kind != ${PACK} || craft > 2.4) && (kind != ${CART} || craft > 1.75);
}
// A corner p of a part of a horse that is ridden or drawing: 0 its body, 1 head, 2 fore and 6 hind legs, 7 neck.
vec3 horse(vec3 p, int part, float swing) {
	if (part == 0) return p * vec3(0.78, 0.26, 0.31) + vec3(0.0, 0.0, 1.14);
	if (part == 1) return p * vec3(0.27, 0.1, 0.13) + vec3(1.2, 0.0, 1.78 - 0.09 * p.x);
	if (part == 7) return p * vec3(0.19 - 0.04 * p.z, 0.1, 0.33) + vec3(0.86 + 0.14 * p.z, 0.0, 1.5);
	float fore = part == 2 ? 1.0 : -1.0;
	return p * vec3(0.09, 0.19, 0.43) + vec3(fore * 0.62 + 0.16 * swing * fore * p.y * (1.0 - p.z), 0.0, 0.43);
}
// Where a corner of theirs is: metres east and south of the point looked at and above the sea; and what they look like there.
vec3 body(out vec3 n, out float above) {
	int kind = int(aWho.z + 0.5), part = int(aNormal.w + 0.5);
	float look = aWho.w, own = fract(look * 31.7), far = distance(aWay.xy, aWay.zw);
	vec4 past = texture(uPast, uOrigin + aWay.xy / uBounds);
	above = -1.0;
	if (!present(kind, own, past)) return vec3(0.0);
	bool animal = kind == ${PACK} || kind >= ${HERD}, busy = kind == ${WORKER} || kind >= ${HERD};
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
	if (kind == ${FELLER}) (there = 0.0, moving = 0.0, way = normalize(aWay.zw - aWay.xy), side = vec2(-way.y, way.x), at = uCorner + aWay.xy, ground = aWho.x);
	if (kind == ${DANCER}) {
		// Round and round, but for those at the tables.
		moving = uSeason.y > 0.5 && uSeason.x < 0.5 ? 0.0 : 1.0;
		there = 1.1 * uTime / far;
		float c = cos(moving * there), s = sin(moving * there);
		vec2 out_ = mat2(c, s, -s, c) * (aWay.zw - aWay.xy);
		(at = uCorner + aWay.xy + out_, ground = mix(aWho.x, aWho.y, c), way = moving > 0.5 ? vec2(-out_.y, out_.x) / far : -out_ / far, side = vec2(-way.y, way.x));
	}
	place(at, ground);
	if (vMpp > 0.9) return vec3(0.0);
	float swing = moving * sin(there * far * (animal ? 4.0 : 4.6)), left = part % 2 == 0 ? 1.0 : -1.0;
	vec3 p = aPosition;
	if (kind == ${BOAT}) {
		// Two halves of a hull, a mast and its sail, and two people.
		if (part < 2) {
			bool end = p.x * left > 0.0;
			p = vec3(left * (end ? 2.7 : 0.0), p.y * (end ? 0.12 : 0.8) * (p.z > 0.0 ? 1.0 : 0.6), p.z > 0.0 ? (end ? 0.85 : 0.55) : -0.3);
		} else if (part < 4) p = 5.0 * past.g < 2.2 ? vec3(0.0) : part == 2 ? p * vec3(0.05, 0.05, 2.3) + vec3(0.3, 0.0, 2.3) : p * vec3(0.05, 1.4, 1.2) + vec3(0.42, 0.0, 3.1);
		else if (part < 8) p = p * (part < 6 ? vec3(0.16, 0.2, 0.3) : vec3(0.1, 0.09, 0.13)) + vec3(left > 0.0 ? 0.7 : -1.0, 0.0, part < 6 ? 0.7 : 1.12);
		else p = vec3(0.0);
		p.z += 0.07 * sin(1.3 * uTime + 40.0 * look);
	} else if (kind == ${CART}) {
		// The bed and the load on it, two wheels of two squares each, and a horse.
		if (part == 3) p = p * vec3(1.15, p.z > 0.0 ? 0.5 : 0.65, own < 0.5 ? 0.55 : 0.3) + vec3(-0.75, 0.0, own < 0.5 ? 1.25 : 1.0);
		else if (part > 3 && part < 8) {
			float round_ = there * far / 0.6 + (part > 5 ? 0.785 : 0.0);
			p = vec3(0.48 * (cos(round_) * p.x + sin(round_) * p.z), 0.05 * p.y, 0.48 * (cos(round_) * p.z - sin(round_) * p.x)) + vec3(-0.8, 0.78 * left, 0.6);
		} else p = horse(p, part == 8 ? 6 : part == 9 ? 7 : part, swing) + vec3(1.6, 0.0, 0.0);
		p.y += 0.9;
	} else if (kind == ${RIDER}) {
		if (part < 3 || part == 6 || part == 7) p = horse(p, part, swing);
		else if (part == 3) p = p * vec3(0.14, 0.23 + 0.03 * p.z, 0.33) + vec3(-0.1, 0.0, 1.72);
		else if (part == 8) p = p * vec3(0.12, 0.11, 0.15) + vec3(-0.08, 0.0, 2.2);
		else if (part == 9) p = p * vec3(0.09, 0.36, 0.33) + vec3(0.02 - 0.1 * p.z, 0.0, 1.12); // both legs
	} else if (animal) {
		vec2 big = SIZES[kind == ${PACK} ? 3 : (kind - ${HERD}) % 10] * (0.8 + 0.25 * own);
		vec3 much = vec3(big.x, big.x, big.y);
		bool grazes = busy && moving == 0.0 && fract(look * 77.0 + floor(uTime / 9.0) * 0.37) < 0.7;
		if (part == 0) p = p * vec3(0.36, kind == ${PACK} ? 0.24 : 0.16, 0.22) * much + vec3(0.0, 0.0, 0.74 * big.y);
		else if (part == 1) p = (p * vec3(0.12, 0.055, 0.09) + vec3(0.56, 0.0, (grazes ? 0.12 : 1.05) - 0.05 * p.x)) * much;
		else if (part == 6) p = (p * vec3(0.09, 0.05, 0.16) + vec3(0.42 + (grazes ? -0.08 : 0.07) * p.z, 0.0, grazes ? 0.42 : 0.9)) * much;
		else if (part == 7) p = (p * vec3(0.02, 0.02, 0.17) + vec3(-0.38 - 0.03 * p.z, 0.02 * sin(3.0 * uTime + 60.0 * look) * (1.0 - p.z), 0.66)) * much;
		else if (part > 7) p = vec3(0.0);
		else {
			float fore = part < 4 ? 1.0 : -1.0;
			p = p * vec3(0.035 * big.x, 0.035 * big.x, 0.28 * big.y) + vec3(fore * 0.3 * big.x, left * 0.1 * big.x, 0.28 * big.y);
			p.x += 0.35 * swing * fore * left * (0.56 * big.y - p.z);
		}
	} else {
		// Those at work reach out; soldiers' arms are 8 and 9, for 4 and 5 are what they carry.
		bool arm = kind == ${SOLDIER} ? part > 7 : part == 4 || part == 5;
		if (arm) p = p * vec3(0.05, 0.05, 0.29) + vec3((kind == ${WORKER} ? 0.5 + 0.35 * sin(2.6 * uTime + 50.0 * look) * (1.0 - moving) : kind == ${SOLDIER} ? 0.12 : -0.4 * swing * left) * (0.5 - 0.5 * p.z), left * 0.25, 1.12);
		else if (part == 0) p = p * vec3(0.12, 0.19, 0.29) * vec3(vec2(1.0 + 0.1 * p.z), 1.0) + vec3(0.0, 0.0, 1.14);
		else if (part == 1) p = p * vec3(0.1, 0.085, 0.12) + vec3(0.0, 0.0, 1.58);
		else if (part < 4) p = p * vec3(0.07, 0.07, 0.36) + vec3(0.45 * swing * left * (0.72 - (0.36 + 0.36 * p.z)), left * 0.09, 0.36);
		else if (part == 6) p = p * vec3(0.17 - 0.04 * p.z, 0.21 - 0.03 * p.z, 0.2) + vec3(0.0, 0.0, 0.72); // the skirt of a tunic
		else if (part == 7) p = p * vec3(0.12, 0.105, 0.06) * vec3(vec2(1.0 - 0.3 * p.z), 1.0) * (kind == ${PILGRIM} ? vec3(2.1, 2.3, 0.7) : vec3(1.0)) + vec3(-0.01, 0.0, 1.7); // hair, a hood, a helmet or a broad hat
		else p = (kind < 2 && own > 0.93 || kind == ${PILGRIM}) && part == 8 ? p * vec3(0.02, 0.02, 0.5) + vec3(0.42 - 0.12 * p.z, 0.3, 0.5) : vec3(0.0); // an old one's stick
		if (kind < 2 && own > 0.93 && part != 8) p.x += 0.3 * max(0.0, p.z - 0.8);
		if (kind == ${FELLER} && part > 3 && part != 6 && part != 7) {
			// Both hands on an axe: slowly up, and down into the tree.
			float beat = fract(0.45 * uTime + 13.0 * look), turn = mix(-0.2, 1.9, beat < 0.75 ? smoothstep(0.0, 0.7, beat) : 1.0 - smoothstep(0.75, 0.85, beat));
			vec2 up = vec2(cos(turn), sin(turn));
			vec3 q = aPosition;
			vec2 bar = part < 6 ? vec2(0.28 - 0.28 * q.z, 0.05 * q.x) : part == 8 ? vec2(0.85 + 0.4 * q.z, 0.025 * q.x) : vec2(1.2 + 0.05 * q.z, -0.1 + 0.11 * q.x);
			p = vec3(bar.x * up.x - bar.y * up.y, part < 6 ? 0.05 * q.y + left * 0.12 * (1.0 + 0.7 * q.z) : 0.025 * q.y, 1.38 + bar.x * up.y + bar.y * up.x);
		}
		if (kind == ${WORKER} && moving == 0.0) p.x += 0.3 * max(0.0, p.z - 0.7); // bent over it
		if (kind != ${SOLDIER}) {
			p *= (own < 0.3 && kind != ${FELLER} ? 0.5 + 1.3 * own : 0.92 + 0.12 * fract(look * 9.1)) * clamp(2.4 * vMpp, 1.0, 1.6); // children too, of 3 to 14; and a little larger from afar
			if (kind != ${FELLER}) p.y += 0.6; // each keeps to their side
		}
	}
	if (kind == ${SOLDIER} || kind == ${RIDER}) {
		float up = kind == ${RIDER} ? 0.85 : 0.0, bears = step(0.9, look);
		if (part == 4) p = aPosition * vec3(0.025, 0.025, 1.15 + 0.5 * bears) + vec3(0.12, 0.3, 1.35 + 0.5 * bears + up);
		else if (part == 5 && bears > 0.0) p = aPosition * vec3(0.75, 0.02, 0.5) + vec3(-0.65, 0.3 + 0.18 * (1.0 - aPosition.x) * sin(4.0 * uTime + 1.3 * aPosition.z), 2.8 + up);
		else if (part == 5) p = aPosition * vec3(aPosition.z > 0.0 ? 0.22 : 0.1, 0.03, 0.32) + vec3(0.05, -0.32, 1.1 + 0.7 * up);
		if (part == 4 && bears == 0.0 && abs(aSince.y + 1.1) < 0.05) p = vec3(1.15 * aPosition.z + 0.6 + 0.4 * sin(7.0 * uTime + 50.0 * look), 0.025 * aPosition.x + 0.3, 0.025 * aPosition.y + 1.3 + up); // thrusts it
		p *= clamp(2.4 * vMpp, 1.0, 1.6);
	}
	n = aNormal.xyz;
	if (aSince.y < -1.2 && aSince.y > -1.5) {
		// Down on one side or the other.
		float turn = (own < 0.5 ? -1.0 : 1.0) * min(1.0, (-1.2 - aSince.y) / 0.2) * 1.5, c = cos(turn), s = sin(turn);
		p = vec3(p.x, p.y * c + p.z * s, p.z * c - p.y * s + 0.2 * abs(s));
		n = vec3(n.x, n.y * c + n.z * s, n.z * c - n.y * s);
	}
	above = p.z;
	n = vec3(n.x * way + n.y * side, n.z);
	return vec3(at + p.x * way + p.y * side, ground + p.z / uLift);
}
`;

const vertex = /* glsl */ `${common}
uniform vec3 uBanner; // the colour of an army's realm
uniform vec3 uDyes[2]; // those of the people here (customs.ts)
out vec2 vCloth; // where on a banner, -1 to 1, or beyond
out vec3 vColour;
out vec3 vNormal;
flat out vec2 vLight;
const vec3 DARK[${SPECIES.length}] = vec3[](${SPECIES.map((s) => s[2]).join(', ')}), PALE[${SPECIES.length}] = vec3[](${SPECIES.map((s) => s[3]).join(', ')});
void main() {
	float above;
	vec3 at = body(vNormal, above);
	if (above == -1.0) { gl_Position = vec4(0.0); return; }
	int kind = int(aWho.z + 0.5), part = int(aNormal.w + 0.5);
	float look = aWho.w, dye = fract(look * 13.3), own = fract(look * 57.1);
	float craft = 5.0 * texture(uPast, uOrigin + aWay.xy / uBounds).g;
	vec3 skin = mix(vec3(0.42, 0.28, 0.2), vec3(0.72, 0.52, 0.4), own), wood = vec3(0.33, 0.24, 0.16);
	vec3 banner = uBanner;
	if (kind == ${GUARD}) (kind = ${SOLDIER}, look *= 0.9, banner = uDyes[0]);
	bool fights = kind == ${SOLDIER} || kind == ${RIDER};
	if (kind == ${CART} ? part < 3 || part > 7 : kind == ${RIDER} && (part < 3 || part == 6 || part == 7)) {
		vColour = mix(DARK[3], PALE[3], own) * (part == 2 || part == (kind == ${CART} ? 8 : 6) ? 0.6 : 1.0);
		if (kind == ${RIDER} && part == 0 && own < 0.4 && craft > 3.5) vColour = 0.8 * banner; // a cloth over the horse
	} else if (kind == ${CART}) vColour = part == 3 && aPosition.z > 0.0 ? (own < 0.5 ? vec3(0.8, 0.75, 0.62) : vec3(0.6, 0.5, 0.28)) : wood; // under a cloth, or sacks and hay
	else if (fights && part > 3 && part < 6) vColour = part == 4 ? 1.25 * wood : banner;
	else if (kind == ${PACK} || kind >= ${HERD}) {
		int species = kind == ${PACK} ? 3 : (kind - ${HERD}) % 10;
		vColour = mix(DARK[species], PALE[species], species == 0 ? 0.3 + 0.7 * sqrt(own) : own);
		if (species == 0 && part > 0) vColour *= own < 0.3 ? 0.3 : 0.8;
		if (part > 1 && part < 6) vColour *= 0.75;
		if (kind == ${PACK} && part == 0 && aPosition.z > 0.0) vColour = vec3(0.62, 0.54, 0.4); // its load
	} else {
		// Wool as it grows, and what their dyes make of it; wanderers wear hides. Men at arms wear leather or mail, under their realm's colours.
		vec3 wool = mix(vec3(0.34, 0.27, 0.2), vec3(0.66, 0.6, 0.5), own), iron = craft < 2.4 ? vec3(0.42, 0.3, 0.2) : vec3(0.5, 0.51, 0.54);
		vColour = craft < 0.9 ? 0.8 * wool * vec3(1.1, 0.95, 0.8) : dye < 0.45 ? wool : mix(wool, uDyes[dye < 0.85 ? 0 : 1], 0.6 + 0.4 * own);
		if (kind == ${PILGRIM} && part != 1 && part != 8) vColour = (part == 7 ? 0.6 : 0.85) * wool; // grey and brown
		else if (kind == ${BOAT}) vColour = part < 3 ? 1.1 * wood : part == 3 ? mix(vec3(0.84, 0.8, 0.7), vec3(0.62, 0.3, 0.22), step(0.75, dye)) : part < 6 ? vColour : skin;
		else if (fights && (part == 3 && kind == ${RIDER} || part == 0 || part > 6)) vColour = part == 1 || part == 8 && kind == ${RIDER} && aPosition.z < 0.0 ? skin : dye < 0.4 && part < 7 ? 0.75 * banner : iron;
		else if (part == 1) vColour = skin;
		else if (part > 7) vColour = part == 8 ? 1.25 * wood : iron;
		else if (part == 7) vColour = kind < 2 && fract(look * 31.7) > 0.93 ? vec3(0.7) : dye > 0.6 ? 0.8 * vColour : mix(vec3(0.12, 0.08, 0.06), vec3(0.5, 0.36, 0.2), fract(look * 23.0)); // grey hair, a hood, or hair
		else if (part == 2 || part == 3) vColour = vec3(0.3, 0.24, 0.18);
	}
	vCloth = fights && part == 5 && look > 0.9 ? aPosition.xz : kind != ${BOAT} && !fights && kind < ${HERD} && kind != ${PACK} && kind != ${CART} && kind != ${PILGRIM} && craft > 0.9 && part == 6 && dye > 0.2 ? vec2(20.0 + aPosition.x + aPosition.y, aPosition.z) : vec2(9.0);
	vLight = aSince.zw;
	gl_Position = lifted(place(at.xy, at.z), kind == ${BOAT} ? 2.0 * uLift : 0.0); // boats above the sea, itself lifted off its bed
}
`;

const fragment = /* glsl */ `
precision highp float;
in vec3 vColour;
in vec3 vNormal;
in vec2 vCloth;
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
	if (vCloth.x < 2.0) {
		// Parted as the arms are (arms.ts), with the sign as a lozenge, for a cloth is small.
		vec2 q = vCloth;
		if (uParted == 1 && q.x > 0.0 || uParted == 2 && q.y < 0.0 || uParted == 3 && q.y < -q.x || uParted == 4 && q.y > 0.5 || uParted == 5 && abs(abs(q.x) - 0.4) < 0.2) c = uOther;
		if (abs(q.x) * 1.5 + abs(q.y) < 0.62) c = uMetal;
	}
	if (vCloth.x > 15.0) {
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
}
`;

const shadowFragment = /* glsl */ `
precision highp float;
out vec4 outColour;
void main() { outColour = vec4(0.02, 0.03, 0.06, 1.0) * 0.3; }
`;

/** Ten boxes, each corner knowing which it belongs to. */
const boxes = (() => {
	const position: number[] = [];
	const normal: number[] = [];
	const index: number[] = [];
	for (let part = 0; part < 10; part++)
		for (let axis = 0; axis < 3; axis++)
			for (const s of [-1, 1]) {
				const first = position.length / 3;
				for (const [u, v] of [
					[-1, -1],
					[1, -1],
					[1, 1],
					[-1, 1]
				]) {
					const corner = [0, 0, 0];
					[corner[axis], corner[(axis + 1) % 3], corner[(axis + 2) % 3]] = [s, u, v];
					position.push(...corner);
					normal.push(...[0, 1, 2].map((k) => (k === axis ? s : 0)), part);
				}
				index.push(first, first + 1, first + 2, first, first + 2, first + 3);
			}
	return { position, normal, index };
})();

/** The people and animals of a tile. */
export type Life = ReturnType<typeof lifeMeshes>;

/** A colour as the shaders take it. */
export const colour = (hex: number): number[] => new Color().setHex(hex, '').toArray();

/** A tile's people and animals and their shadows, from populate's output. */
export function lifeMeshes(shared: Shared, life: Float32Array) {
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('aPosition', new Float32BufferAttribute(boxes.position, 3));
	geometry.setAttribute('aNormal', new Float32BufferAttribute(boxes.normal, 4));
	const buffer = new InstancedInterleavedBuffer(life, LIFE_STRIDE);
	['aWay', 'aWho', 'aSince'].forEach((name, k) =>
		geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, 4 * k))
	);
	geometry.setIndex(boxes.index);
	geometry.instanceCount = life.length / LIFE_STRIDE;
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
		new Mesh(geometry, material(vertex, fragment, uniforms, { side: 2 })),
		new Mesh(
			geometry,
			material(shadowVertex, shadowFragment, uniforms, {
				transparent: true,
				premultipliedAlpha: true,
				depthWrite: false,
				side: 2
			})
		)
	];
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
		/** Puts an army under a realm's colours. */
		dress({ field, other, metal, parted }: Arms) {
			uniforms.uBanner.value = colour(field);
			uniforms.uOther.value = colour(other);
			uniforms.uMetal.value = colour(metal);
			uniforms.uParted.value = parted;
		},
		destroy: () => {
			geometry.dispose();
			for (const mesh of meshes) mesh.material.dispose();
		}
	};
}
