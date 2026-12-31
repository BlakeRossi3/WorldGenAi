import { describe, expect, it } from 'vitest';
import { sunAt } from './space.ts';
import { stretches } from './sun.ts';

describe('stretches', () => {
	it('covers all a view sees, without a gap', () => {
		for (let pitch = 0; pitch < 1.4; pitch += 0.1) {
			const parts = stretches(pitch);
			const slant = Math.tan(pitch) / 3;
			expect(parts[0][0]).toBeCloseTo(1 / (1 + slant));
			if (slant < 0.8) expect(parts.at(-1)![1]).toBeCloseTo(1 / (1 - slant));
			if (parts.length > 1) expect(parts[1][0]).toBe(parts[0][1]);
			for (const [near, far] of parts) expect(far).toBeGreaterThanOrEqual(near);
		}
	});

	it('takes one map for a view from above, two for a tilted one', () => {
		expect(stretches(0)).toHaveLength(1);
		expect(stretches(1.2)).toHaveLength(2);
	});
});

describe('sunAt', () => {
	it('stands highest by day, sinks till dusk without a jump, and never leaves the north-west', () => {
		const up = Array.from({ length: 101 }, (_, k) => sunAt(k / 100)[2]);
		expect(up[0]).toBeCloseTo(0.5736);
		expect(Math.min(...up)).toBe(up[50]);
		expect(up[50]).toBeCloseTo(Math.sin((13 * Math.PI) / 180));
		for (let k = 1; k <= 100; k++) expect(Math.abs(up[k] - up[k - 1])).toBeLessThan(0.015);
		for (const night of [0, 0.3, 0.5, 1]) {
			const [east, south, high] = sunAt(night);
			expect(east).toBeLessThan(0);
			expect(south).toBe(east);
			expect(Math.hypot(east, south, high)).toBeCloseTo(1);
		}
	});
});
