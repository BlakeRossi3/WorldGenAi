import { describe, expect, it } from 'vitest';
import { Pace } from './pace.ts';

/** Runs `pace` for `seconds` on a device whose frames take `cost(scale)` ms; returns the scales it chose. */
function run(pace: Pace, seconds: number, cost: (scale: number) => number): number[] {
	const seen = [pace.scale];
	for (let t = 0; t < seconds * 1000;) {
		const ms = cost(pace.scale);
		pace.frame(ms);
		t += ms;
		if (pace.scale !== seen.at(-1)) seen.push(pace.scale);
	}
	return seen;
}
/** A frame that draws for `ms` at full sharpness, shown at the next beat of a 60 Hz screen. */
const screen = (ms: number) => (scale: number) => Math.ceil((ms * scale ** 2) / 16.7) * 16.7;

describe('Pace', () => {
	it('stays sharp while frames are quick, and through single slow ones', () => {
		const pace = new Pace();
		let n = 0;
		expect(run(pace, 20, () => (n++ % 10 ? 16.7 : 90))).toEqual([1]);
	});

	it('settles on a sharpness the device keeps up with, trying a finer one ever more rarely', () => {
		const pace = new Pace();
		const changes = run(pace, 60, screen(26));
		expect(screen(26)(Math.min(...changes))).toBeLessThan(17);
		expect(changes.length).toBeLessThan(12);
	});

	it('returns to full sharpness when the load lifts', () => {
		const pace = new Pace();
		run(pace, 10, screen(40));
		expect(pace.scale).toBeLessThan(0.7);
		run(pace, 60, screen(8));
		expect(pace.scale).toBe(1);
	});

	it('does not blur the picture where that wins nothing', () => {
		const pace = new Pace();
		run(pace, 20, () => 33);
		expect(pace.scale).toBe(1);
	});
});
