import { describe, expect, it } from 'vitest';
import { decodeTile } from './tiles.ts';

describe('decodeTile', () => {
	it('reads little-endian elevations with their border, then the cover bytes', () => {
		const size = 2;
		const bytes = new Uint8Array(16 * 2 + 4);
		const view = new DataView(bytes.buffer);
		view.setUint16(0, 65535, true);
		view.setUint16(2 * 5, 32768, true);
		bytes.set([0, 1, 2, 0], 32);
		const tile = decodeTile(bytes.buffer, size);
		expect(tile.elevation).toHaveLength(16);
		expect(tile.elevation[0]).toBe(1);
		expect(tile.elevation[5]).toBeCloseTo(0.5, 4);
		expect([...tile.cover]).toEqual([0, 1, 2, 0]);
	});
});
