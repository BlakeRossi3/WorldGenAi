import { describe, expect, it } from 'vitest';
import { PERIOD, RIVER_MARGIN, riverStrips, subdivide, waveTable } from './water.ts';

describe('waveTable', () => {
	it('uses periodic wave vectors near the requested lengths, with deep-water dispersion', () => {
		for (const w of waveTable()) {
			expect(Number.isInteger(w.a) && Number.isInteger(w.b)).toBe(true);
			expect(w.wavelength).toBeCloseTo(PERIOD / Math.hypot(w.a, w.b), 6);
			// ω² = g k: a 100 m wave has a period of about 8 s.
			expect((2 * Math.PI * w.hertz) ** 2).toBeCloseTo((9.81 * 2 * Math.PI) / w.wavelength, 6);
		}
		const lakes = waveTable().filter((w) => w.lakeSlope > 0);
		expect(Math.max(...lakes.map((w) => w.wavelength))).toBeLessThan(40);
	});
});

describe('riverStrips', () => {
	// A straight river running east, 2 units (2.5 km) long, widening downstream.
	const strips = riverStrips([{ points: [0, 0, 1, 1, 0, 4, 2, 0, 9] }], 1250, 0.001);

	it('puts a vertex past each bank at every (subdivided) point, the margin beyond true width', () => {
		expect(strips.position.length).toBe(9 * 4);
		// 15 m wide at the source: banks ±7.5 m north and south of the course, the strip a margin beyond.
		const edge = 7.5 * RIVER_MARGIN;
		const banks = strips.position.slice(0, 4).map((v) => v * 1250);
		[0, edge, 0, -edge].forEach((v, i) => expect(banks[i]).toBeCloseTo(v, 9));
		expect(strips.index.slice(0, 6)).toEqual([0, 1, 2, 1, 3, 2]);
		expect(strips.index).toHaveLength(8 * 6);
	});

	it('carries distance downstream, side, width and the distance left to the mouth', () => {
		const last = strips.flow.length - 6;
		expect(strips.flow.slice(0, 3)).toEqual([0, RIVER_MARGIN, 15]);
		expect(strips.flow[last]).toBeCloseTo(2500, 6);
		expect(strips.flow.slice(last + 1, last + 3)).toEqual([RIVER_MARGIN, 135]);
		expect(strips.edge.slice(0, 2)).toEqual([15, 2500]);
		expect(strips.tangent.slice(0, 2)).toEqual([1, 0]);
	});

	it('never draws a river narrower than the minimum', () => {
		const wide = riverStrips([{ points: [0, 0, 1, 1, 0, 1] }], 1250, 0.5);
		expect(wide.position[1]).toBeCloseTo(0.5 * RIVER_MARGIN, 9);
	});
});

describe('subdivide', () => {
	it('passes through the input points', () => {
		const path = [0, 0, 1, 10, 5, 2, 20, 0, 3];
		const out = subdivide(path, 4);
		expect(out.slice(0, 3)).toEqual([0, 0, 1]);
		expect(out.slice(12, 15)).toEqual([10, 5, 2]);
		expect(out.slice(-3)).toEqual([20, 0, 3]);
		expect(out.length).toBe(9 * 3);
	});
});
