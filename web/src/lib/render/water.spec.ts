import { describe, expect, it } from 'vitest';
import { PERIOD, Rivers, riverStrips, subdivide, waveTable } from './water.ts';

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
	const strips = riverStrips([{ points: [0, 0, 1, 1, 0, 4, 2, 0, 9] }], 1250, 4);

	it('puts two vertices, for the left and right edge, at every (subdivided) point', () => {
		expect(strips.position.length).toBe(9 * 2 * 4);
		expect(strips.position.slice(0, 4)).toEqual([0, 0, 0, 0]);
		expect(strips.index.slice(0, 6)).toEqual([0, 1, 2, 1, 3, 2]);
		expect(strips.index).toHaveLength(8 * 6);
	});

	it('carries distance downstream, side, width and the distance left to the mouth', () => {
		const last = strips.flow.length - 6;
		// 15 m wide at the source.
		expect(strips.flow.slice(0, 6)).toEqual([0, 1, 15, 0, -1, 15]);
		expect(strips.flow[last]).toBeCloseTo(2500, 6);
		expect(strips.flow.slice(last + 1, last + 3)).toEqual([1, 135]);
		expect(strips.mouth.slice(0, 2)).toEqual([2500, 2500]);
		expect(strips.tangent.slice(0, 2)).toEqual([1, 0]);
	});
});

describe('Rivers', () => {
	it('gives a square the stretches that reach it, and nothing where no river runs', () => {
		const rivers = new Rivers(riverStrips([{ points: [10, 5, 1, 60, 5, 1, 110, 5, 1] }], 1250, 4));
		const quads = (x: number, y: number, size: number) =>
			(rivers.within(x, y, size, 0.1)?.getIndex()?.count ?? 0) / 6;
		expect(quads(0, 0, 200)).toBe(8); // two steps of four, each once though it spans squares
		expect(quads(20, 0, 10)).toBe(1);
		expect(quads(20, 5.05, 10)).toBe(1); // just outside, within the margin
		expect(quads(20, 6, 10)).toBe(0);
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
