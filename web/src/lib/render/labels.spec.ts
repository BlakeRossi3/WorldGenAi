import { describe, expect, it } from 'vitest';
import { alongArc, fitArc, march, onScreen, straightest, within } from './labels.ts';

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

	it('bends with a curved range', () => {
		const bowl: number[] = [];
		for (let x = -50; x <= 50; x += 5) bowl.push(x, 0.01 * x * x);
		expect(fitArc(bowl).k).toBeCloseTo(0.01);
	});
});

describe('march', () => {
	it("starts in the attacker's land, crosses the border and goes on as the war does", () => {
		const [ours, theirs] = [
			[0, 0, 10, 0, 20, 0],
			[30, 0, 40, 0, 50, 0]
		];
		const [early, late] = [march(ours, theirs, 0, 1), march(ours, theirs, 1, 1)];
		expect(early.from[0]).toBeLessThan(21);
		expect(early.to[0]).toBeGreaterThan(30);
		expect(late.to[0]).toBeGreaterThan(early.to[0]);
	});
});

describe('within', () => {
	it('shortens a line that would run off the map, and only that', () => {
		const arc = fitArc(line(0)); // x from 50 to 150
		expect(within(arc, 400, 400)).toEqual(arc);
		const { cx, length } = within(arc, 120, 400);
		expect(cx + length / 2).toBeLessThan(108);
		expect(cx + length / 2).toBeGreaterThan(105);
	});

	it('turns a steep line first, so its ends stay on the map', () => {
		const { cx, dx, length } = within(fitArc(line(85)), 120, 400);
		expect((Math.acos(dx) * 180) / Math.PI).toBeCloseTo(40);
		expect(cx + (dx * length) / 2).toBeLessThan(108);
	});
});

describe('onScreen', () => {
	it('turns with the view, never upside down or steeper than 40°, and drops out behind the eye', () => {
		const slope = (project: (x: number, y: number) => [number, number, number]) => {
			const arc = onScreen(fitArc(line(20)), project)!;
			return (Math.atan2(arc.dy, arc.dx) * 180) / Math.PI;
		};
		expect(slope((x, y) => [2 * x, 2 * y, 1])).toBeCloseTo(20);
		expect(slope((x, y) => [-x, -y, 1])).toBeCloseTo(20); // the view turned half round
		expect(slope((x, y) => [-y, x, 1])).toBeCloseTo(-40); // a quarter: 110°, that is -70°
		expect(onScreen(fitArc(line(20)), () => null)).toBeNull();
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

describe('straightest', () => {
	it('puts a river’s name on the stretch in view that bends least', () => {
		const course: number[] = [];
		for (let x = 0; x <= 600; x += 5)
			course.push(x < 20 ? NaN : x, 300 + (x < 300 ? 25 * Math.sin(x / 12) : 0)); // winds, then runs straight
		const arc = straightest(course, 80)!;
		expect(arc.cx).toBeGreaterThan(300);
		expect(arc.cy).toBeCloseTo(300);
		expect(arc.length).toBeCloseTo(80);
		expect(straightest(course.slice(0, 100), 80)).toBeNull(); // only the winding part
		expect(straightest(course, 700)).toBeNull(); // longer than the river
	});
});
