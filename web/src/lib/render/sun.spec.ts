import { describe, expect, it } from 'vitest';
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
