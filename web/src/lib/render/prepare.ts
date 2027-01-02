import type { MapInfo } from '#lib/data/contract.ts';
import { BORDER, type TerrainTile } from '#lib/data/tiles.ts';
import { raise } from './buildings.ts';
import { populate } from './life.ts';
import { plantTrees } from './vegetation.ts';

/** A square of the map: zoom, column, row. */
export type Square = readonly [z: number, x: number, y: number];

/** Trees are drawn on tiles with pixels finer than this (metres): zoom 13. Coarser tiles paint forest as canopy. */
export const TREE_PIXEL = 1.5;
/** The same for the trees people keep, in hedges, orchards and gardens. */
const KEPT_PIXEL = 4;
/** The most parts across a tile whose range of heights is kept, a power of two. */
export const CELLS = 64;

/** A tile ready for the graphics card. */
export interface Prepared {
	/** (size + 2 BORDER)² heights, metres, border included; over water, its surface. */
	elevation: Float32Array<ArrayBuffer>;
	/** Lowest and highest ground (metres) of the tile and its parts, down to CELLS × CELLS of them (see rangeAt). */
	ranges: Float32Array;
	/** Per pixel: ocean, lake (255 or 0, so filtering gives smooth shores), depth (on land: blown sand), rain. */
	wet: Uint8Array<ArrayBuffer>;
	/** Per pixel: height above drainage, distance from a river's water, shadow of the hills, sky seen. */
	near: Uint8Array<ArrayBuffer>;
	/** Per pixel: how much the land is used, how far a road is, how deep the ice, whose land it is. */
	used: Uint8Array<ArrayBuffer>;
	brooks: TerrainTile['brooks'];
	/** Any sea or lake on the tile. */
	water: boolean;
	/** Any ground above water. */
	land: boolean;
	/** plantTrees' output, on the finer tiles. */
	trees: Float32Array | null;
	/** raise's output: the buildings on it. */
	buildings: Float32Array;
	/** Of the towns on tiles that don't show their houses: x, y (metres from the corner), and what their roofs and walls are made of (tonesLibrary). */
	towns: [x: number, y: number, roof: number, walls: number][];
	/** populate's output, on the finest tiles. */
	life: Float32Array | null;
}

/** Height of the permanent snowline (m) at map row `y`. */
export const snowline = (map: MapInfo, y: number) =>
	map.snowlineNorth + ((map.snowlineSouth - map.snowlineNorth) * y) / map.height;

/** Everything about a tile that takes time to work out; runs in tile.worker.ts (PERF-002). */
export function prepare(
	tile: TerrainTile,
	map: MapInfo,
	[z, x, y]: Square,
	seed: number
): Prepared {
	const size = map.width / 2 ** z;
	const span = size * map.kilometresPerUnit * 1000;
	const pixel = span / map.tileSize;
	const lines: [number, number] = [snowline(map, y * size), snowline(map, (y + 1) * size)];
	const fine = [tile, map, x * span, y * span, pixel, lines, seed] as const;
	const n = tile.cover.length;
	const wet = new Uint8Array(n * 4);
	const near = new Uint8Array(n * 4);
	const used = new Uint8Array(n * 4);
	for (let p = 0; p < n; p++) {
		wet[p * 4] = tile.cover[p] === 1 ? 255 : 0;
		wet[p * 4 + 1] = tile.cover[p] === 2 ? 255 : 0;
		wet[p * 4 + 2] = tile.depth[p];
		wet[p * 4 + 3] = tile.rain[p];
		near[p * 4] = tile.hand[p];
		near[p * 4 + 1] = tile.bank[p];
		near[p * 4 + 2] = tile.shadow[p];
		near[p * 4 + 3] = tile.sky[p];
		used[p * 4] = tile.use[p];
		used[p * 4 + 1] = tile.road[p];
		used[p * 4 + 2] = tile.ice[p];
		used[p * 4 + 3] = tile.rank[p];
	}
	const close = pixel < TREE_PIXEL;
	const trees = pixel < KEPT_PIXEL ? plantTrees(...fine, !close) : null;
	return {
		elevation: tile.elevation,
		ranges: ranges(tile.elevation, map.tileSize),
		wet,
		near,
		used,
		brooks: tile.brooks,
		water: tile.cover.some((c) => c !== 0),
		land: tile.cover.includes(0),
		trees,
		life: close ? populate(...fine, trees!) : null,
		towns: tile.buildings
			.filter((b) => b.kind === 37)
			.map((b) => [b.x * span, b.y * span, b.roof + 0.1 * b.tint[0], b.walls + 0.1 * b.tint[1]]),
		buildings: raise(tile, map.tileSize, pixel, (lines[0] + lines[1]) / 2, x * span, y * span)
	};
}

function ranges(heights: Float32Array, size: number): Float32Array {
	const out = new Float32Array(2 * rangeAt(2 * CELLS, 0, 0));
	const step = size / CELLS;
	for (let n = CELLS; n; n >>= 1)
		for (let j = 0; j < n; j++)
			for (let i = 0; i < n; i++) {
				let [low, high] = [Infinity, -Infinity];
				if (n === CELLS) {
					// One sample beyond on each side: the ground between samples of neighbouring parts.
					for (let b = j * step - 1; b <= (j + 1) * step; b++)
						for (let a = i * step - 1; a <= (i + 1) * step; a++) {
							const h = heights[(b + BORDER) * (size + 2 * BORDER) + a + BORDER];
							if (h < low) low = h;
							if (h > high) high = h;
						}
				} else
					for (let k = 0; k < 4; k++) {
						const p = rangeAt(2 * n, 2 * i + (k & 1), 2 * j + (k >> 1));
						low = Math.min(low, out[2 * p]);
						high = Math.max(high, out[2 * p + 1]);
					}
				out.set([low, high], 2 * rangeAt(n, i, j));
			}
	return out;
}

/** Where a tile's ranges hold part (i, j) of it cut n × n: after those of it whole, cut 2 × 2, 4 × 4 and so on. */
export const rangeAt = (n: number, i: number, j: number) => (n * n - 1) / 3 + j * n + i;
