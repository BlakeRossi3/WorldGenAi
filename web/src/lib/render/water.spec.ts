import { describe, expect, it } from 'vitest';
import { brookGeometry, Rivers, riverStrips, STEPS, subdivide } from './water.ts';

describe('riverStrips', () => {
	// A straight river running east, 2 units (2.5 km) long, widening downstream.
	const strips = riverStrips([{ points: [0, 0, 1, 1, 0, 4, 2, 0, 9] }], 1250, STEPS);

	it('puts two vertices, for the left and right edge, at every (subdivided) point', () => {
		expect(strips.position.length).toBe(9 * 2 * 4);
		expect(strips.position.slice(0, 4)).toEqual([0, 0, 0, 0]);
		expect(strips.index.slice(0, 6)).toEqual([0, 1, 2, 1, 3, 2]);
		expect(strips.index).toHaveLength(8 * 6);
	});

	it('carries distance downstream, side, width and the distance to the nearer end', () => {
		const last = strips.flow.length - 8;
		// 15 m wide at the source.
		expect(strips.flow.slice(0, 3)).toEqual([0, 1, 15]);
		expect(strips.flow.slice(4, 7)).toEqual([0, -1, 15]);
		expect(strips.flow[last]).toBeCloseTo(2500, 6);
		expect(strips.flow.slice(last + 1, last + 3)).toEqual([1, 400]);
		expect(strips.mouth[0]).toBe(0);
		expect(strips.tangent.slice(0, 2)).toEqual([1, 0]);
	});
});

describe('Rivers', () => {
	it('gives a square the stretches that reach it, and nothing where no river runs', () => {
		const rivers = new Rivers([{ points: [10, 5, 1, 60, 5, 1, 110, 5, 1] }], 1250, STEPS);
		const quads = (x: number, y: number, size: number) =>
			(rivers.within(x, y, size, 0.1)?.getIndex()?.count ?? 0) / 6;
		expect(quads(0, 0, 200)).toBe(8); // two steps of four, each once though it spans squares
		expect(quads(15, 0, 10)).toBe(1);
		expect(quads(15, 5.05, 10)).toBe(1); // just outside, within the margin
		expect(quads(15, 6, 10)).toBe(0);
	});
});

describe('brookGeometry', () => {
	it('puts a point more between any two, and foams where the water falls', () => {
		const brook = new Float32Array([0, 0.5, 2, 100, 50, 0.5, 0.5, 4, 90, 100]);
		const { aPosition, aFlow, aWater } = brookGeometry([brook], 10, 20, 2, 1250)!.attributes;
		expect(aPosition.count).toBe(6);
		expect([aPosition.getX(4), aPosition.getY(4)]).toEqual([11, 21]);
		expect([aFlow.getX(2), aFlow.getZ(2)]).toEqual([75, 3]); // metres from the spring, width
		expect([aWater.getX(2), aWater.getY(0)].map((v) => +v.toFixed(1))).toEqual([95, 0.8]);
		expect(brookGeometry([], 10, 20, 2, 1250)).toBeNull();
	});
});

describe('Rivers.level', () => {
	it('lets a river fall in the first tenth of a step, and foam on below', () => {
		const rivers = new Rivers(
			[{ points: [0, 0, 1, 0.1, 0, 1, 0.2, 0, 1, 0.3, 0, 1] }],
			1250,
			STEPS
		);
		rivers.level([[50, 50, 20, 19.9]]);
		const water = rivers.within(0, 0, 1, 0)!.getAttribute('aWater');
		const at = (k: number) => [water.getX(2 * k), water.getY(2 * k)].map((v) => +v.toFixed(2));
		expect([0, 4, 5, 6, 7, 8].map((k) => at(k)[0])).toEqual([50, 50, 20, 20, 20, 20]);
		expect([at(0)[1], at(5)[1]]).toEqual([0, 1]);
		expect(at(12)[1]).toBeLessThan(0.3);
	});
});

describe('subdivide', () => {
	it('passes through the input points', () => {
		const path = [0, 0, 1, 10, 5, 2, 20, 0, 3];
		const out = subdivide(path, STEPS);
		expect(out.slice(0, 3)).toEqual([0, 0, 1]);
		expect(out.slice(12, 15)).toEqual([10, 5, 2]);
		expect(out.slice(-3)).toEqual([20, 0, 3]);
		expect(out.length).toBe(9 * 3);
	});
});
