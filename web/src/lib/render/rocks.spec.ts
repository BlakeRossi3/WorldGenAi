import { expect, it } from 'vitest';
import { boulder } from './rocks.ts';

it('hollows a cave into the east side of a crag, high enough to walk in, and leaves stones whole', () => {
	const inside = (cave: boolean) => {
		const { corners } = boulder(cave);
		return Array.from({ length: corners.length / 4 }, (_, k) =>
			corners.slice(4 * k, 4 * k + 4)
		).filter(([, , , deep]) => deep > 0.9);
	};
	expect(inside(false)).toEqual([]);
	const walls = inside(true);
	expect(walls.length).toBeGreaterThan(100);
	// A crag is 9.5 m high (works.ts).
	expect(9.5 * Math.max(...walls.map(([, , z]) => z))).toBeGreaterThan(3);
	for (const [x, y] of walls) expect(Math.abs(y)).toBeLessThan(x);
});
