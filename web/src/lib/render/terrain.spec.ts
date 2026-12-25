import { describe, expect, it } from 'vitest';
import type { TerrainTile } from '#lib/data/tiles.ts';
import { packWet } from './terrain.ts';

describe('packWet', () => {
	it('packs ocean, lake, depth and rain per pixel', () => {
		const tile = {
			cover: new Uint8Array([1, 2, 0]),
			depth: new Uint8Array([7, 8, 0]),
			rain: new Uint8Array([10, 20, 30])
		} as TerrainTile;
		expect([...packWet(tile)]).toEqual([255, 0, 7, 10, 0, 255, 8, 20, 0, 0, 0, 30]);
	});
});
