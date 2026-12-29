import { expect, it } from 'vitest';
import { flame } from './volcanoes.ts';

it('lets an eruption cool within a lifetime and its lava green over within centuries', () => {
	expect(flame(0, false)).toEqual([1, 1]);
	const [warm, bare] = flame(25, false);
	expect(warm).toBeGreaterThan(0.2);
	expect(warm).toBeLessThan(0.8);
	expect(bare).toBe(1);
	expect(flame(100, false)).toEqual([0, 1]);
	expect(flame(450, false)[1]).toBeCloseTo(0.5);
	expect(flame(Infinity, false)).toEqual([0, 0]);
	expect(flame(Infinity, true)).toEqual([1, 1]);
});
