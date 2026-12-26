import { describe, expect, it } from 'vitest';
import { CHOP, SWELL, waves } from './sea.ts';

describe('waves', () => {
	it.each([SWELL, CHOP])(
		'repeat with their texture and keep to their lengths and speeds',
		(band) => {
			const all = waves(band);
			for (const [a, b, hertz] of all) {
				expect(Number.isInteger(a) && Number.isInteger(b)).toBe(true);
				const length = band.side / Math.hypot(a, b);
				expect(length).toBeGreaterThan(band.waves[1] * 0.9);
				expect(length).toBeLessThan(band.waves[0] * 1.2);
				// ω² = g k: a 100 m wave has a period of about 8 s.
				expect((2 * Math.PI * hertz) ** 2).toBeCloseTo((9.81 * 2 * Math.PI) / length, 6);
			}
			expect(new Set(all.map(([a, b]) => `${a},${b}`)).size).toBeGreaterThan(0.9 * all.length);
		}
	);
});
