import { expect, it } from 'vitest';
import type { MapInfo, WorldDocument } from '#lib/data/contract.ts';
import type { TerrainTile } from '#lib/data/tiles.ts';
import { bend, courses, Oxbows } from './oxbows.ts';
import { Rivers, riverStrips, STEPS } from './water.ts';

// A river 100 m wide runs east along y = 1 over a map 2.048 km wide; its loop stood out to the south, until the year 5000.
const map = { width: 2.048, height: 2.048, tileSize: 128, kilometresPerUnit: 1 } as MapInfo;
const strength = (100 / 15) ** (2 / 3);
const world = {
	map,
	rivers: [{ name: null, points: [0, 0.4, 0.8, 1.2, 1.6, 2].flatMap((x) => [x, 1, strength]) }],
	oxbows: [
		{
			river: 0,
			from: 1,
			to: 4,
			year: 5000,
			silted: 6000,
			points: [0.4, 1, 0.4, 1.3, 0.6, 1.7, 1, 1.8, 1.4, 1.7, 1.6, 1.3, 1.6, 1].flatMap((v, k) =>
				k % 2 ? [v, strength] : [v]
			)
		}
	]
} as unknown as WorldDocument;
const at = (x: number, y: number) => Math.floor(y / 0.016) * 128 + Math.floor(x / 0.016);

function tile(year: number) {
	const t = {
		cover: new Uint8Array(128 * 128),
		bank: new Uint8Array(128 * 128).fill(255),
		use: new Uint8Array(128 * 128).fill(200),
		road: new Uint8Array(128 * 128),
		buildings: [
			{ x: 0.5, y: 1.8 / 2.048 },
			{ x: 0.5, y: 0.68 }
		]
	} as unknown as TerrainTile;
	for (let x = 0; x < 2.048; x += 0.016) t.bank[at(x, 1)] = 0;
	const loops = new Oxbows(world);
	const near = loops.near([0, 0, 0], year);
	bend(t, map, [0, 0, 0], loops.bends(near));
	return { near, tile: t };
}

it('runs a river through its loop, then leaves it a lake, then dry land', () => {
	const before = tile(4000);
	expect(before.near).toEqual([~0]);
	expect([at(1, 1), at(1, 1.8), at(0.1, 1)].map((p) => before.tile.bank[p])).toEqual([255, 0, 0]);
	expect([at(1, 1.8), at(1, 1.4)].map((p) => before.tile.use[p])).toEqual([0, 200]);
	expect(before.tile.buildings).toHaveLength(1);

	const lake = tile(5500);
	expect(lake.near).toEqual([0]);
	expect([at(1, 1), at(1, 1.8)].map((p) => lake.tile.bank[p])).toEqual([0, 0]);

	const after = tile(6000);
	expect(after.near).toEqual([]);
	expect(after.tile.buildings).toHaveLength(2);
});

it('tells the water when each stretch of it runs', () => {
	const all = courses(world);
	const { years } = riverStrips(all, 1000, [0]);
	const pairs = Array.from({ length: years.length / 4 }, (_, k) => years.slice(4 * k, 4 * k + 2));
	expect(pairs.slice(0, 6).map(([from]) => from)).toEqual([-1e4, -1e4, 5000, 5000, -1e4, -1e4]);
	expect(pairs.slice(6)).toEqual(
		[5060, 5530, 6000, 6000, 6000, 5530, 5060].map((silted) => [5000, silted])
	);
	// Near and far tiles measure the same way along it.
	const [far, close] = [[0], STEPS].map((steps) => riverStrips(all, 1000, steps));
	expect(far.flow.at(-4)).toBe(close.flow.at(-4));
	expect(far.mouth.at(-1)).toBe(close.mouth.at(-1));
	expect(new Rivers(all, 1000, STEPS).within(0.9, 1.7, 0.2, 0)).not.toBeNull();
});
