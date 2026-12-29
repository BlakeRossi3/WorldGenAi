import type { MapInfo } from '#lib/data/contract.ts';
import { fetchTile } from '#lib/data/tiles.ts';
import { flood } from './deltas.ts';
import { prepare, type Square } from './prepare.ts';

/** Asks for a tile, or, with only an id, drops that request. */
export interface TileRequest {
	id: number;
	tile?: {
		seed: number;
		engineVersion: string;
		map: MapInfo;
		square: Square;
		deltas: number[];
		reach: number[];
	};
}

const running = new Map<number, AbortController>();

/** Fetches, decodes, packs and plants tiles off the main thread (PERF-002); answers { id, tile }, null if it failed. */
self.onmessage = async ({ data: { id, tile } }: MessageEvent<TileRequest>) => {
	if (!tile) return running.get(id)?.abort();
	const { seed, engineVersion, map, square, deltas, reach } = tile;
	const abort = new AbortController();
	running.set(id, abort);
	try {
		const raw = await fetchTile(seed, engineVersion, map, ...square, abort.signal);
		flood(raw, map, square, deltas, reach);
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
	running.delete(id);
};
