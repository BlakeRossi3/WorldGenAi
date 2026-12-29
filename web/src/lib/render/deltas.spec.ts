import { expect, it } from 'vitest';
import type { MapInfo } from '#lib/data/contract.ts';
import type { TerrainTile } from '#lib/data/tiles.ts';
import { flood, reaches } from './deltas.ts';

const map = { width: 1600, tileSize: 4 } as MapInfo;
const deltas = [100, 100, 90, 900, 900, 90]; // two, far apart

it('makes only the tiles a delta reaches anew, a step at a time', () => {
	expect(reaches(deltas, [0.5, 0.5], map, [4, 1, 1])).toEqual([32, 64]);
	expect(reaches(deltas, [0.501, 1], map, [4, 1, 1])).toEqual([33, 64]);
	expect(reaches(deltas, [0.5, 0.5], map, [4, 5, 5])).toEqual([64, 64]);
});

it('puts the sea back where a delta had not come yet, and takes its houses away', () => {
	const plane = (value: number) => new Uint8Array(16).fill(value);
	const make = () =>
		({
			elevation: new Float32Array(20 * 20).fill(1),
			silt: plane(0).map((_, p) => [0, 60, 120, 250][p % 4]),
			...{ cover: plane(0), depth: plane(0), hand: plane(1), bank: plane(1) },
			...{ use: plane(9), road: plane(1), rank: plane(1) },
			buildings: [0.1, 0.9].map((x) => ({ x, y: 0.5 }))
		}) as unknown as TerrainTile;
	const [then, now] = [make(), make()];
	flood(then, map, [4, 1, 1], deltas, [20, 64]);
	expect([...then.cover.slice(0, 4)]).toEqual([0, 0, 1, 1]);
	expect(then.depth[3]).toBeGreaterThan(then.depth[2]); // deeper the further out
	expect([...then.elevation.slice(8 * 20 + 8, 8 * 20 + 12)]).toEqual([1, 1, 0, 0]);
	expect(then.buildings.map(({ x }) => x)).toEqual([0.1]);
	flood(now, map, [4, 1, 1], deltas, [64, 64]);
	expect(now).toEqual(make());
});
