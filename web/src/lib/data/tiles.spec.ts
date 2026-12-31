import { describe, expect, it, vi } from 'vitest';
import type { MapInfo } from './contract.ts';
import { BORDER, BROOK, decodeTile, fetchTile } from './tiles.ts';

describe('decodeTile', () => {
	it('undoes the elevation prediction, scales levels to metres above the sea, then reads the planes and the buildings', () => {
		const map = { tileSize: 2, seaLevel: 0.25, metresPerElevation: 1000 } as MapInfo;
		const side = 2 + 2 * BORDER;
		const n = side * side;
		const bytes = new Uint8Array(8 + n * 2 + 12 * 4 + 4 + 4 * BROOK + 14);
		const view = new DataView(bytes.buffer);
		view.setFloat32(0, 0.25, true);
		view.setFloat32(4, 0.5 / 16383, true);
		// Levels 16383 at the origin, then -1 to its right: 16382; below the origin +2 (top row prediction is left).
		const residual = (i: number, r: number) =>
			([bytes[8 + i], bytes[8 + n + i]] = [(r * 2) ^ (r >> 31), ((r * 2) ^ (r >> 31)) >> 8]);
		residual(0, 16383);
		residual(1, -1);
		residual(side, -16383);
		residual(side + 1, 3); // predicted 16382 + 0 - 16383 = -1, so level 2
		// Planes as folded differences: from 0, from the left, from above, from the middle one of left, up and left + up - up-left; mod 256.
		const planes = [
			[0, 2, 4, 3], // 0 1 2 0
			[1, 2, 16, 0], // 255 0 7 0
			[100, 2, 4, 2],
			[0, 2, 1, 8],
			[18, 1, 3, 1],
			[0, 128, 4, 127], // in steps of 4: 0 64 2 0
			[128, 127, 125, 2], // 64 0 1 1
			[100, 78, 156, 255], // in steps of 2: 50 89 128 0
			[8, 24, 248, 255], // 4 16 128 0
			[0, 100, 120, 119],
			[0, 14, 3, 2],
			[0, 2, 255, 254]
		].flat();
		bytes.set(
			[
				...planes,
				...[1, 0, 1, 0], // one brook of one point
				...new Uint8Array(new Float32Array([0.5, 1, 3, 100, 250]).buffer),
				...[0, 128, 0, 64, 127, 0, 95, 0, 44, 1, 17, 2 + (1 << 6), 51, 26 + (3 << 6)]
			],
			8 + n * 2
		);
		const tile = decodeTile(bytes.buffer, map);
		expect(tile.elevation).toHaveLength(n);
		expect(tile.elevation[0]).toBeCloseTo(500, 3);
		expect(tile.elevation[1]).toBeCloseTo((500 * 16382) / 16383, 3);
		expect(tile.elevation[side]).toBe(0);
		expect(tile.elevation[side + 1]).toBeCloseTo((500 * 2) / 16383, 3);
		expect(tile.elevation[2]).toBeCloseTo(tile.elevation[1], 6); // zero residuals repeat the prediction
		expect([...tile.cover]).toEqual([0, 1, 2, 0]);
		expect([...tile.depth]).toEqual([255, 0, 7, 0]);
		expect([...tile.rain]).toEqual([50, 51, 52, 53]);
		expect([...tile.hand]).toEqual([0, 1, 255, 3]);
		expect([...tile.bank]).toEqual([9, 8, 7, 6]);
		expect([...tile.shadow]).toEqual([0, 255, 8, 0]);
		expect([...tile.sky]).toEqual([255, 0, 4, 4]);
		expect([...tile.use]).toEqual([100, 178, 255, 0]);
		expect([...tile.road]).toEqual([8, 32, 255, 0]);
		expect([...tile.ice]).toEqual([0, 50, 60, 0]);
		expect([...tile.rank]).toEqual([0, 7, 254, 255]);
		expect([...tile.silt]).toEqual([0, 1, 128, 255]);
		expect(tile.brooks.map((run) => [...run])).toEqual([[0.5, 1, 3, 100, 250]]);
		expect(tile.buildings).toEqual([
			{
				x: 0.5,
				y: 0.25,
				way: [1, 0],
				width: 9.5,
				depth: 30,
				height: 4.25,
				kind: 2,
				look: 51,
				walls: 2,
				roof: 3,
				tint: [1, 3]
			}
		]);
	});
});

describe('fetchTile', () => {
	it('asks another server when the first does not begin to answer', async () => {
		vi.useFakeTimers();
		const asked = vi
			.fn<typeof fetch>()
			.mockReturnValueOnce(new Promise(() => {}))
			.mockResolvedValue(new Response(null, { status: 418 }));
		const tile = expect(fetchTile(1, 'v', {} as MapInfo, 3, 2, 1, asked)).rejects.toThrow('418');
		await vi.advanceTimersByTimeAsync(1000);
		expect(asked).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(2000);
		await tile;
		expect(asked).toHaveBeenLastCalledWith('/api/worlds/1/tiles/3/2/1?v=v&again');
		vi.useRealTimers();
	});
});
