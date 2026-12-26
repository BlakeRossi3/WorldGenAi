import { describe, expect, it } from 'vitest';
import type { MapInfo } from '#lib/data/contract.ts';
import type { TerrainTile } from '#lib/data/tiles.ts';
import { CELLS, prepare } from './prepare.ts';

describe('prepare', () => {
	const size = 64;
	const map = {
		width: 1600,
		height: 1000,
		tileSize: size,
		kilometresPerUnit: 1.25,
		snowlineNorth: 2000,
		snowlineSouth: 3000
	} as MapInfo;
	const plane = (...first: number[]) => {
		const bytes = new Uint8Array(size * size);
		bytes.set(first);
		return bytes;
	};
	const elevation = Float32Array.from({ length: (size + 2) ** 2 }, (_, i) => i);
	const tile: TerrainTile = {
		elevation,
		cover: plane(1, 2, 0),
		depth: plane(7, 8, 0),
		rain: plane(10, 20, 30),
		hand: plane(1, 2, 3),
		bank: plane(4, 5, 6),
		shadow: plane(7, 8, 9)
	};
	const ready = prepare(tile, map, [4, 0, 0], 1);

	it('packs the fields the shaders read together', () => {
		expect([...ready.wet.slice(0, 12)]).toEqual([255, 0, 7, 10, 0, 255, 8, 20, 0, 0, 0, 30]);
		expect([...ready.near.slice(0, 12)]).toEqual([1, 4, 7, 0, 2, 5, 8, 0, 3, 6, 9, 0]);
		expect(ready.water).toBe(true);
	});

	it('gives each part the range of its heights and those just beyond it', () => {
		const row = size + 2;
		expect([...ready.ranges.slice(0, 4)]).toEqual([0, 2 * row + 2, 1, 2 * row + 3]);
		expect(ready.ranges).toHaveLength(CELLS * CELLS * 2);
	});

	it('finds cliffs', () => {
		expect(ready.steep).toBe(false);
		expect(prepare(tile, map, [15, 8000, 9000], 1).steep).toBe(true);
	});

	it('plants trees on the finest tiles only', () => {
		expect(ready.trees).toBeNull();
		expect(prepare(tile, map, [15, 8000, 9000], 1).trees).not.toBeNull();
	});
});
