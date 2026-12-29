import { describe, expect, it } from 'vitest';
import type { MapInfo } from '#lib/data/contract.ts';
import { BORDER, type TerrainTile } from '#lib/data/tiles.ts';
import { CELLS, prepare, rangeAt } from './prepare.ts';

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
	const elevation = Float32Array.from({ length: (size + 2 * BORDER) ** 2 }, (_, i) => i);
	const tile: TerrainTile = {
		elevation,
		cover: plane(1, 2, 0),
		depth: plane(7, 8, 0),
		rain: plane(10, 20, 30),
		hand: plane(1, 2, 3),
		bank: plane(4, 5, 6),
		shadow: plane(7, 8, 9),
		sky: plane(1, 1, 2),
		use: plane(3, 4, 5),
		road: plane(6, 7, 8),
		ice: plane(9, 0, 1),
		rank: plane(0, 7, 255),
		silt: plane(),
		brooks: [],
		buildings: []
	};
	const ready = prepare(tile, map, [4, 0, 0], 1);

	it('packs the fields the shaders read together', () => {
		expect([...ready.wet.slice(0, 12)]).toEqual([255, 0, 7, 10, 0, 255, 8, 20, 0, 0, 0, 30]);
		expect([...ready.near.slice(0, 12)]).toEqual([1, 4, 7, 1, 2, 5, 8, 1, 3, 6, 9, 2]);
		expect([...ready.used.slice(0, 8)]).toEqual([3, 6, 9, 0, 4, 7, 0, 7]);
		expect(ready.water).toBe(true);
		expect(ready.land).toBe(true);
	});

	it('gives each part the range of its heights and those just beyond it', () => {
		const row = size + 2 * BORDER;
		const first = (BORDER - 1) * (row + 1);
		const parts = 2 * rangeAt(CELLS, 0, 0);
		expect([...ready.ranges.slice(parts, parts + 4)]).toEqual(
			[0, 2 * row + 2, 1, 2 * row + 3].map((k) => first + k)
		);
		// The whole tile's comes first, gathered from its parts'.
		expect([...ready.ranges.slice(0, 2)]).toEqual([first, first + (size + 1) * (row + 1)]);
	});

	it('plants trees on the finest tiles only', () => {
		expect(ready.trees).toBeNull();
		expect(prepare(tile, map, [15, 8000, 9000], 1).trees).not.toBeNull();
	});
});
