import { expect, it } from 'vitest';
import type { History } from '#lib/data/history.ts';
import { dammed, SCAR, sheet, unpack } from './lakes.ts';

it('fills a lake while its dam holds, then leaves the rubble for a while', () => {
	const lakes = [
		{ cell: 7, from: 1003, to: 1250, dead: 9 },
		{ cell: 8, from: 9000, to: 10000, dead: 0 },
		{ cell: 9, from: 2000, to: 3000, dead: 0 }
	];
	const history = { doc: { years: 10000, lakes } } as unknown as History;
	const at = (year: number) =>
		dammed(history, year).map(({ cell, age, burst }) => [cell, age, burst]);
	expect(at(1000)).toEqual([]);
	expect(at(1010)).toEqual([[7, 7, false]]);
	expect(at(1250)).toEqual([[7, 247, true]]);
	expect(at(1250 + SCAR)).toEqual([]);
	expect(dammed(history, 2990)[0].meadow).toBe(false);
	expect(dammed(history, 3000)[0].meadow).toBe(true); // silted up, not burst
	expect(at(10000)[0]).toEqual([8, 1000, false]); // still there at the end
});

it('reaches under the banks but not past the dam', () => {
	// A dam from north to south at x 10, and three squares of water west of it.
	const spot = unpack([10, 5, 80, 40, 10, 4, 10, 6, 1, 5, 7, 9]);
	expect(spot.squares).toEqual([
		[7, 5],
		[8, 5],
		[9, 5]
	]);
	expect(spot.up[0]).toBeCloseTo(-1);
	const columns = sheet(spot).map(([i]) => i);
	expect(Math.min(...columns)).toBe(5);
	expect(Math.max(...columns)).toBe(9);
});
