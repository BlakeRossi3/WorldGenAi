import type { MapInfo } from '#lib/data/contract.ts';
import { fetchTile } from '#lib/data/tiles.ts';
import { flood } from './deltas.ts';
import { bend, type Bend } from './oxbows.ts';
import { prepare, type Square } from './prepare.ts';

/** Asks for a tile. */
export interface TileRequest {
	id: number;
	tile: {
		seed: number;
		engineVersion: string;
		map: MapInfo;
		square: Square;
		deltas: number[];
		reach: number[];
		bends: Bend[];
	};
}

/** Fetches, decodes, packs and plants tiles off the main thread (PERF-002); answers { id, tile }, null if it failed. */
self.onmessage = async ({ data: { id, tile } }: MessageEvent<TileRequest>) => {
	const { seed, engineVersion, map, square, deltas, reach, bends } = tile;
	try {
		const raw = await fetchTile(seed, engineVersion, map, ...square);
		flood(raw, map, square, deltas, reach);
		bend(raw, map, square, bends);
		const ready = prepare(raw, map, square, seed);
		const { elevation, ranges, wet, near, used, buildings, trees, life } = ready;
		const transfer = [
			elevation,
			ranges,
			wet,
			near,
			used,
			buildings,
			...(trees && life ? [trees, life] : [])
		].map((a) => a.buffer);
		self.postMessage({ id, tile: ready }, { transfer });
	} catch {
		self.postMessage({ id, tile: null });
	}
};
