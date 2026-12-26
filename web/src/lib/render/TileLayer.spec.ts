import { describe, expect, it } from 'vitest';
import type { MapInfo } from '#lib/data/contract.ts';
import { BORDER } from '#lib/data/tiles.ts';
import { Camera } from './camera.ts';
import type { Square } from './prepare.ts';
import { sample, select, within } from './TileLayer.ts';

const map = {
	width: 1600,
	height: 1000,
	tileSize: 256,
	maxZoom: 13,
	kilometresPerUnit: 1.25
} as MapInfo;

function squares(view: Partial<Camera>, detail = 2): Square[] {
	const c = new Camera(1250);
	Object.assign(c, { x: 800, y: 500, width: 800, height: 600 }, view);
	c.update();
	return select(map, c, 1, detail, () => [0, 0]);
}

describe('select', () => {
	it('covers the view once with tiles whose samples are at most `detail` pixels apart', () => {
		const flat = squares({ mpp: 100 });
		// 200 to 100 m a sample: zoom 6 (122 m); the view is 64 by 48 units of 25-unit tiles.
		expect(new Set(flat.map(([z]) => z))).toEqual(new Set([6]));
		expect(flat.length).toBeGreaterThanOrEqual(3 * 2);
		expect(flat.length).toBeLessThanOrEqual(5 * 4);
		expect(new Set(flat.map(String)).size).toBe(flat.length);
		expect(squares({ mpp: 1e-3 }).every(([z]) => z === 13)).toBe(true);
	});

	it('starts nearest the middle and uses coarser tiles towards the horizon', () => {
		const tilted = squares({ mpp: 5, pitch: 1.2 });
		expect(tilted[0][0]).toBe(10); // as from straight above
		expect(tilted[0][0] - Math.min(...tilted.map(([z]) => z))).toBeGreaterThanOrEqual(2);
		expect(tilted.length).toBeLessThan(80);
	});

	it('leaves out what lies off the map', () => {
		expect(squares({ x: -500, y: -500, mpp: 100 })).toEqual([]);
		for (const [z, x, y] of squares({ x: 1590, y: 995, mpp: 100 })) {
			expect(x * (1600 / 2 ** z)).toBeLessThan(1600);
			expect(y * (1600 / 2 ** z)).toBeLessThan(1000);
		}
	});
});

describe('within', () => {
	it('places a square in its ancestors', () => {
		expect(within([5, 10, 7], 0)).toEqual([0, 0, 1]);
		expect(within([5, 11, 6], 2)).toEqual([0.75, 0.5, 0.25]);
	});
});

describe('sample', () => {
	it('reads heights between samples at pixel centres, border included', () => {
		const size = 4;
		const side = size + 2 * BORDER;
		// Height: pixels from the west edge.
		const slope = new Float32Array(side ** 2).map((_, i) => (i % side) - BORDER + 0.5);
		expect(sample(slope, size, 0.5, 0.5)).toBeCloseTo(2);
		expect(sample(slope, size, 0, 0.3)).toBeCloseTo(0);
		expect(sample(slope, size, 1, 1)).toBeCloseTo(4);
	});
});
