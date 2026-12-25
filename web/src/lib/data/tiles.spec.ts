import { describe, expect, it } from 'vitest';
import type { MapInfo } from './contract.ts';
import { decodeTile } from './tiles.ts';

describe('decodeTile', () => {
	it('undoes the elevation prediction, scales levels over the tile range to metres above the sea, then reads the six planes', () => {
		const map = { tileSize: 2, seaLevel: 0.25, metresPerElevation: 1000 } as MapInfo;
		const n = 16;
		const bytes = new Uint8Array(8 + n * 2 + 6 * 4);
		const view = new DataView(bytes.buffer);
		view.setFloat32(0, 0.25, true);
		view.setFloat32(4, 0.75, true);
		// Levels 16383 at the origin, then -1 (0xffff) to its right: 16382; below the origin +2 (top row prediction is left).
		const residual = (i: number, r: number) =>
			([bytes[8 + i], bytes[8 + n + i]] = [r & 255, (r >> 8) & 255]);
		residual(0, 16383);
		residual(1, -1);
		residual(4, -16383);
		residual(5, 3); // predicted 16382 + 0 - 16383 = -1, so level 2
		bytes.set(
			[0, 1, 2, 0, 255, 0, 7, 0, 50, 51, 52, 53, 0, 1, 255, 3, 9, 8, 7, 6, 0, 255, 9, 0],
			8 + n * 2
		);
		const tile = decodeTile(bytes.buffer, map);
		expect(tile.elevation).toHaveLength(16);
		expect(tile.elevation[0]).toBe(500);
		expect(tile.elevation[1]).toBeCloseTo((500 * 16382) / 16383, 3);
		expect(tile.elevation[4]).toBe(0);
		expect(tile.elevation[5]).toBeCloseTo((500 * 2) / 16383, 3);
		expect(tile.elevation[2]).toBeCloseTo(tile.elevation[1], 6); // zero residuals repeat the prediction
		expect([...tile.cover]).toEqual([0, 1, 2, 0]);
		expect([...tile.depth]).toEqual([255, 0, 7, 0]);
		expect([...tile.rain]).toEqual([50, 51, 52, 53]);
		expect([...tile.hand]).toEqual([0, 1, 255, 3]);
		expect([...tile.bank]).toEqual([9, 8, 7, 6]);
		expect([...tile.shadow]).toEqual([0, 255, 9, 0]);
	});
});
