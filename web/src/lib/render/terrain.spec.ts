import { describe, expect, it } from 'vitest';
import type { MapInfo } from '#lib/data/contract.ts';
import { tileData, toHalf } from './terrain.ts';

describe('toHalf', () => {
	it('encodes [0, 1] as IEEE half floats, rounding to nearest', () => {
		expect([0, 1, 0.5, 0.25, 1 / 3].map(toHalf)).toEqual([0, 0x3c00, 0x3800, 0x3400, 0x3555]);
		expect(toHalf(1 - 2 ** -12)).toBe(0x3c00); // rounds up into the next exponent
	});
});

describe('tileData', () => {
	const map = { tileSize: 2, metresPerElevation: 5000 } as MapInfo;
	const tile = {
		elevation: new Float32Array(16).map((_, i) => 0.1 + i * 0.01),
		depth: new Float32Array(16).fill(1 / 5000),
		cover: new Uint8Array([1, 2, 0, 0]),
		rain: new Uint8Array([10, 20, 30, 40]),
		hand: new Uint8Array([0, 1, 2, 255]),
		bank: new Uint8Array([5, 6, 7, 255])
	};

	it('scales elevation over its range and packs water, depth, rain and nearness per pixel', () => {
		const data = tileData(tile, map);
		expect(data.low).toBeCloseTo(0.1);
		expect(data.high).toBeCloseTo(0.25);
		expect([data.elev[0], data.elev[15]]).toEqual([0, 0x3c00]);
		// 1 m of water already takes 7 of 255 steps.
		expect([...data.wet.slice(0, 8)]).toEqual([255, 0, 7, 10, 0, 255, 7, 20]);
		expect([...data.near]).toEqual([0, 5, 1, 6, 2, 7, 255, 255]);
		expect(data.water).toBe(true);
		expect(tileData({ ...tile, cover: new Uint8Array(4) }, map).water).toBe(false);
	});
});
