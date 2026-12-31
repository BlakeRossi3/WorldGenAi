import { describe, expect, it } from 'vitest';
import { BORDER, type TerrainTile } from '#lib/data/tiles.ts';
import { raise, sorted } from './buildings.ts';
import { APSE, BAY, END, FLYER } from './churches.ts';

describe('raise', () => {
	it('puts fences and gardens last, to be left out from afar', () => {
		const building = {
			x: 0,
			y: 0,
			way: [1, 0],
			width: 1,
			depth: 1,
			height: 1,
			look: 0,
			walls: 0,
			roof: 0,
			tint: [0, 0]
		};
		const flat = new Float32Array(100);
		const tile = {
			...{ elevation: flat, shadow: flat, sky: flat, rain: flat, use: flat, rank: flat },
			buildings: [8, 0, 11, 9, 1].map((kind) => ({ ...building, kind }))
		} as unknown as TerrainTile;
		const raised = raise(tile, 2, 8, 3000, 0, 0);
		expect([0, 1, 2, 3, 4].map((k) => raised[22 * k + 7])).toEqual([0, 9, 1, 8, 11]);
	});

	it('puts a shrine beside a road here and there, never on it', () => {
		const size = 64;
		const plane = () => new Uint8Array(size * size);
		const tile = {
			elevation: new Float32Array((size + 2 * BORDER) ** 2),
			...{ shadow: plane(), sky: plane(), rain: plane(), use: plane(), cover: plane() },
			rank: plane().fill(255),
			// Metres from the middle of a road that runs east, 32 a metre.
			road: plane().map((_, p) => Math.min(255, 32 * Math.abs(Math.floor(p / size) - 32))),
			buildings: []
		} as unknown as TerrainTile;
		const rows = Array.from({ length: 40 }, (_, k) => raise(tile, size, 1, 3000, 64 * k, 0));
		const there = rows.filter((row) => row.length);
		expect(there.length).toBeGreaterThan(3);
		expect(there.length).toBeLessThan(20);
		for (const row of there) {
			expect(row[7]).toBe(36);
			expect(Math.abs(row[1] - 32.5)).toBeGreaterThan(1.4);
			expect(Math.abs(row[1] - 32.5)).toBeLessThan(3.6);
		}
	});

	it('stands a building on its ground, its ridge along the longer side', () => {
		const size = 4;
		const side = size + 2 * BORDER;
		const tile = {
			// Rising 2 m a pixel to the east.
			elevation: Float32Array.from({ length: side * side }, (_, i) => 2 * ((i % side) - BORDER)),
			shadow: new Uint8Array(size * size).fill(51),
			sky: new Uint8Array(size * size).fill(255),
			rain: new Uint8Array(size * size).fill(50),
			use: new Uint8Array(size * size).fill(255),
			rank: new Uint8Array(size * size).fill(9),
			buildings: [
				{
					x: 0.5,
					y: 0.25,
					way: [1, 0],
					width: 6,
					depth: 10,
					height: 5,
					kind: 1,
					look: 0,
					walls: 3,
					roof: 1,
					tint: [0, 0]
				}
			]
		} as unknown as TerrainTile;
		const [x, y, east, south, length, breadth, ...rest] = raise(tile, size, 8, 3000, 0, 0);
		expect([x, y]).toEqual([16, 8]);
		expect([Math.abs(east), south]).toEqual([0, 1]);
		expect([length, breadth]).toEqual([10, 6]);
		expect(rest.slice(0, 6)).toEqual([5, 1, 0, 4, 0.25, 0]);
		expect(rest[6]).toBeCloseTo(0.8);
		expect(rest.slice(10, 12)).toEqual([3, 1]);
	});
});

it('builds a church in bays between two ends, and holds a high nave up from outside', () => {
	const church = (long: number, wide: number, high: number) => {
		const parts = sorted(
			Float32Array.from([0, 0, 1, 0, long, wide, high, 2, ...new Array<number>(14).fill(0)])
		);
		return [BAY, END, APSE, FLYER].map((shape) => parts[shape + 1][0].length / 22);
	};
	const [bays, ends, , flyers] = church(104, 13, 21);
	expect([bays, ends]).toEqual([20, 2]);
	expect(flyers).toBeGreaterThan(4);
	expect(church(28, 8, 8)).toEqual([7, 2, 0, 0]);
	expect(church(12, 12, 17)).toEqual([0, 0, 1, 0]);
});
