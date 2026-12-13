import { Rectangle } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { MapInfo } from '#lib/data/contract.ts';
import { closeUpFade, covering, standIns, tileZoom } from './TileLayer.ts';

const map = { width: 1600, height: 1000, tileSize: 256, maxZoom: 13 } as MapInfo;

describe('tile choice', () => {
	it('rounds to the tile zoom whose pixels are nearest the screen, within bounds', () => {
		expect(tileZoom(map, 0.16)).toBe(0);
		expect(tileZoom(map, 1)).toBe(3); // 6.25 tiles of 256 px across: 2^2.64
		expect(tileZoom(map, 0.75)).toBe(2); // 2^2.23: rounds down where ceil would double the tiles
		expect(tileZoom(map, 1e6)).toBe(13);
	});

	it('covers the view with whole tiles inside the map, nearest the centre first', () => {
		const tiles = covering(map, new Rectangle(150, 250, 300, 100), 3); // tiles are 200 units at zoom 3
		expect(tiles).toHaveLength(3);
		expect(tiles[0]).toEqual([3, 1, 1]);
		expect(covering(map, new Rectangle(-500, -500, 600, 600), 3)).toEqual([[3, 0, 0]]);
		expect(covering(map, new Rectangle(-500, -500, 400, 400), 3)).toEqual([]);
		expect(covering(map, new Rectangle(0, 0, 1600, 1000), 1)).toHaveLength(4); // 2 rows: 1000 / 800
	});

	it('stands in the nearest ready ancestor and ready descendants for a missing tile', () => {
		const ready = new Set(['0/0/0', '3/2/2', '6/40/40', '6/41/40', '7/80/80', '8/160/160']);
		const has = (k: string) => ready.has(k);
		expect(standIns(5, 10, 10, has)).toEqual(['3/2/2']);
		// Up to the root for an ancestor; descendants two zooms down only (8/160/160 is three).
		expect(standIns(5, 20, 20, has)).toEqual(['0/0/0', '6/40/40', '6/41/40', '7/80/80']);
		expect(standIns(0, 0, 0, () => false)).toEqual([]);
	});

	it('fades the close-up in between 400 and 200 metres per pixel', () => {
		expect(closeUpFade(800)).toBe(0);
		expect(closeUpFade(283)).toBeCloseTo(0.5, 2);
		expect(closeUpFade(10)).toBe(1);
	});
});
