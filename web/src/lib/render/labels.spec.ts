import { describe, expect, it } from 'vitest';
import { alongArc, fitArc } from './labels.ts';

const line = (degrees: number, from = -50, to = 50) => {
	const [dx, dy] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
	const points: number[] = [];
	for (let i = 0; i <= 20; i++) {
		const t = from + ((to - from) * i) / 20;
		points.push(100 + t * dx, 200 + t * dy);
	}
	return points;
};

describe('fitArc', () => {
	it('follows a range along its axis, through its centre, reading left to right', () => {
		const arc = fitArc(line(20, 50, -50));
		expect(Math.atan2(arc.dy, arc.dx)).toBeCloseTo((20 * Math.PI) / 180);
		expect([arc.cx, arc.cy]).toEqual([expect.closeTo(100), expect.closeTo(200)]);
		expect(arc.length).toBeCloseTo(100);
		expect(arc.k).toBeCloseTo(0);
	});

	it('lays a steep range at 40° at most, and bends with a curved one', () => {
		expect(Math.atan2(fitArc(line(80)).dy, fitArc(line(80)).dx)).toBeCloseTo((40 * Math.PI) / 180);
		const bowl: number[] = [];
		for (let x = -50; x <= 50; x += 5) bowl.push(x, 0.01 * x * x);
		expect(fitArc(bowl).k).toBeCloseTo(0.01);
	});
});

describe('alongArc', () => {
	it('centres letters on the range, spaced by their widths and the gap', () => {
		const spots = alongArc(fitArc(line(0)), [2, 2, 2], 1);
		spots.forEach((s, i) => {
			expect(s.x).toBeCloseTo(97 + 3 * i, 1);
			expect(s.y).toBeCloseTo(200);
			expect(s.angle).toBeCloseTo(0);
		});
	});

	it('eases a sharp bend so the name turns through 30° at most', () => {
		const bowl: number[] = [];
		for (let x = -50; x <= 50; x += 5) bowl.push(x, 0.01 * x * x);
		const spots = alongArc(fitArc(bowl), Array<number>(12).fill(5), 2);
		const turn = spots[spots.length - 1].angle - spots[0].angle;
		expect(Math.abs(turn)).toBeLessThanOrEqual(Math.PI / 6 + 0.02);
		expect(Math.abs(turn)).toBeGreaterThan(Math.PI / 8);
	});
});
