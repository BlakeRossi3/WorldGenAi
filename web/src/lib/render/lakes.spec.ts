import { expect, it } from 'vitest';
import type { History } from '#lib/data/history.ts';
import { dammed, SCAR, sheet, unpack } from './lakes.ts';

it('fills a lake over years, lets it run out or silt up, and leaves the rubble for a while', () => {
	const lakes = [
		{ cell: 7, from: 1003, to: 1250, dead: 9 },
		{ cell: 8, from: 9000, to: 10000, dead: 0 },
		{ cell: 9, from: 2000, to: 3000, dead: 0 }
	];
	const history = { doc: { years: 10000, lakes } } as unknown as History;
	const at = (year: number) => dammed(history, year)[0];
	expect(at(1000)).toBeUndefined();
	expect(at(1010)).toMatchObject({ cell: 7, age: 7, gap: 0, meadow: 0 });
	expect(at(1040)).toMatchObject({ full: 1, stands: 1 });
	expect(at(1250)).toMatchObject({ full: 1, gap: 0 });
	expect(at(1290)).toMatchObject({ full: 0, gap: 1, stands: 1 });
	expect(at(1250 + SCAR)).toBeUndefined();
	expect(at(2590).meadow).toBe(0);
	expect(at(2800).meadow).toBeCloseTo(0.5); // silt fills it from the shores
	expect(at(3000)).toMatchObject({ full: 1, gap: 0, meadow: 1 });
	expect(at(10000)).toMatchObject({ cell: 8, full: 1, meadow: 0 }); // still there at the end
	// And none of it in a jump.
	for (let year = 1004; year < 3300; year++)
		for (const share of ['stands', 'gap', 'full', 'meadow'] as const)
			if (at(year) && at(year - 1) && at(year).cell === at(year - 1).cell)
				expect(Math.abs(at(year)[share] - at(year - 1)[share])).toBeLessThan(0.2);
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
