import type { MapInfo } from '#lib/data/contract.ts';
import type { TerrainTile } from '#lib/data/tiles.ts';
import { plantTrees } from './vegetation.ts';

/** A square of the map: zoom, column, row. */
export type Square = readonly [z: number, x: number, y: number];

/** Trees are drawn on tiles with pixels finer than this (metres): zoom 13. Coarser tiles paint forest as canopy. */
export const TREE_PIXEL = 1.5;
/** Parts across a tile whose range of heights is kept. */
export const CELLS = 64;

/** A tile ready for the graphics card. */
export interface Prepared {
	/** (size + 2)² heights, metres, border included; over water, its surface. */
	elevation: Float32Array<ArrayBuffer>;
	/** Lowest and highest ground (metres) of each of the tile's CELLS × CELLS parts. */
	ranges: Float32Array;
	/** Per pixel: ocean, lake (255 or 0, so filtering gives smooth shores), depth, rain. */
	wet: Uint8Array<ArrayBuffer>;
	/** Per pixel: height above drainage, distance from a river's water, shadow of the hills; one spare. */
	near: Uint8Array<ArrayBuffer>;
	/** Any cliffs on the tile: ground that climbs as far as it goes, across one of its parts. */
	steep: boolean;
	/** Any sea or lake on the tile. */
	water: boolean;
	/** plantTrees' output, on the finest tiles. */
	trees: Float32Array | null;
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
	const n = tile.cover.length;
	const wet = new Uint8Array(n * 4);
	const near = new Uint8Array(n * 4);
	for (let p = 0; p < n; p++) {
		wet[p * 4] = tile.cover[p] === 1 ? 255 : 0;
		wet[p * 4 + 1] = tile.cover[p] === 2 ? 255 : 0;
		wet[p * 4 + 2] = tile.depth[p];
		wet[p * 4 + 3] = tile.rain[p];
		near[p * 4] = tile.hand[p];
		near[p * 4 + 1] = tile.bank[p];
		near[p * 4 + 2] = tile.shadow[p];
	}
	const parts = ranges(tile.elevation, map.tileSize);
	const across = span / CELLS;
	return {
		elevation: tile.elevation,
		ranges: parts,
		steep: parts.some((high, k) => k % 2 === 1 && high - parts[k - 1] > across),
		wet,
		near,
		water: tile.cover.some((c) => c !== 0),
		trees: pixel < TREE_PIXEL ? plantTrees(tile, map, x * span, y * span, pixel, lines, seed) : null
	};
}

function ranges(heights: Float32Array, size: number): Float32Array {
	const out = new Float32Array(CELLS * CELLS * 2);
	const step = size / CELLS;
	for (let j = 0; j < CELLS; j++)
		for (let i = 0; i < CELLS; i++) {
			let [low, high] = [Infinity, -Infinity];
			// One sample beyond on each side: the ground between samples of neighbouring parts.
			for (let b = j * step; b <= (j + 1) * step + 1; b++)
				for (let a = i * step; a <= (i + 1) * step + 1; a++) {
					const h = heights[b * (size + 2) + a];
					if (h < low) low = h;
					if (h > high) high = h;
				}
			out.set([low, high], (j * CELLS + i) * 2);
		}
	return out;
}
