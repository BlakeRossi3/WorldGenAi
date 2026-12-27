import { describe, expect, it } from 'vitest';
import { swing } from './seasons.ts';

describe('swing', () => {
	const line = (latitude: number) => (33 - 0.0072 * latitude ** 2) / 0.0065;

	it('is about what it is at places on Earth', () => {
		expect(swing(line(52), 750)).toBeCloseTo(11.7, 0); // Berlin 9.5, Warsaw 11
		expect(swing(line(15), 1500)).toBeLessThan(4); // the tropics hardly have a winter
	});

	it('grows inland, where less rain falls', () => {
		expect(swing(line(50), 300)).toBeGreaterThan(swing(line(50), 1500) + 4);
	});
});
