import { expect, it } from 'vitest';
import type { History, Moment } from '#lib/data/history.ts';
import { FORT, layout, MOUND, standing, STONES, TEMPLE } from './works.ts';

it('mans a fort for a while, leaves its walls when they are stone, and empties a temple with its country', () => {
	const works = [FORT, TEMPLE, 3].map((what) => ({
		what,
		year: 1000,
		cell: 0,
		realm: 0,
		ruler: 0
	}));
	const realms = [{ rulers: [{ faith: -1 }] }];
	const history = { doc: { monuments: works, realms, faiths: [] } } as unknown as History;
	const at = (year: number, craft: number, people: number) =>
		standing(history, { year, craft: [craft], people: [people] } as unknown as Moment).map(
			({ what, ruin }) => [what, ruin]
		);
	expect(at(900, 3, 500)).toEqual([]);
	expect(at(1100, 3, 500)).toEqual([
		[FORT, 0],
		[TEMPLE, 0]
	]); // the third stands in town
	expect(at(1350, 3, 500)).toEqual([
		[FORT, 1],
		[TEMPLE, 0]
	]);
	expect(at(2000, 3, 0)).toEqual([[TEMPLE, 1]]);
	expect(at(2000, 5, 0)).toEqual([
		[FORT, 1],
		[TEMPLE, 1]
	]);
});

it('lays every kind of work out within the clearing it gets', () => {
	for (const what of [STONES, MOUND, TEMPLE, FORT])
		for (let reveres = 0; reveres < 8; reveres++)
			for (const stone of [false, true])
				for (const { x, y, up, size } of layout(what, 2, stone, reveres, 17)) {
					expect(Math.hypot(x, y) + size[0] / 2).toBeLessThan(35);
					expect(up).toBeGreaterThanOrEqual(0);
				}
});
