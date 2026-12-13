import { describe, expect, it } from 'vitest';
import { decodeTile } from './tiles.ts';

describe('decodeTile', () => {
	it('reads elevations and depths scaled over the tile range, then the cover, rain, hand and bank planes', () => {
		const size = 2;
		const bytes = new Uint8Array(12 + 16 * 4 + 16);
		const view = new DataView(bytes.buffer);
		view.setFloat32(0, 0.25, true);
		view.setFloat32(4, 0.75, true);
		view.setFloat32(8, 0.5, true);
		view.setUint16(12, 65535, true);
		view.setUint16(12 + 2 * 5, 32768, true);
		view.setUint16(12 + 32 + 2 * 5, 65535, true);
		bytes.set([0, 1, 2, 0, 50, 51, 52, 53, 0, 1, 255, 3, 9, 8, 7, 6], 12 + 64);
		const tile = decodeTile(bytes.buffer, size);
		expect(tile.elevation).toHaveLength(16);
		expect(tile.elevation[0]).toBe(0.75);
		expect(tile.elevation[1]).toBe(0.25);
		expect(tile.elevation[5]).toBeCloseTo(0.5, 4);
		expect(tile.depth[5]).toBe(0.5);
		expect(tile.depth[0]).toBe(0);
		expect([...tile.cover]).toEqual([0, 1, 2, 0]);
		expect([...tile.rain]).toEqual([50, 51, 52, 53]);
		expect([...tile.hand]).toEqual([0, 1, 255, 3]);
		expect([...tile.bank]).toEqual([9, 8, 7, 6]);
	});
});
