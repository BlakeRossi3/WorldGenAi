import { expect, it } from 'vitest';
import type { History, Moment } from '#lib/data/history.ts';
import {
	CAMP,
	CAVE,
	LAIR,
	FIELD,
	FORT,
	HARBOUR,
	layout,
	LIBRARY,
	MOUND,
	roomFor,
	STONES,
	TEMPLE
} from './layouts.ts';
import { caves, grown, standing } from './works.ts';

it('mans a fort for a while, leaves its walls when they are stone, and empties a temple with its country', () => {
	const works = [FORT, TEMPLE, 3].map((what) => ({
		what,
		year: 1000,
		cell: 0,
		realm: 0,
		ruler: 0,
		raised: [] as number[]
	}));
	const realms = [{ rulers: [{ faith: -1 }] }];
	const doc = { monuments: works, realms, faiths: [], wars: [], disasters: [] };
	const history = { doc } as unknown as History;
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
	works[0].raised = [1200];
	expect(at(1450, 3, 500)[0]).toEqual([FORT, 0]);
	expect(at(2000, 3, 0)).toEqual([
		[FORT, 1],
		[TEMPLE, 1]
	]);
});

it('leaves only a ruin of a temple whose stones were carried off, though people live there', () => {
	const monuments = [
		{ what: TEMPLE, year: 1000, cell: 0, realm: 0, ruler: 0, robbed: 1500, raised: [] }
	];
	const realms = [{ rulers: [{ faith: -1 }] }];
	const doc = { monuments, realms, faiths: [], wars: [], disasters: [] };
	const at = (year: number) =>
		standing(
			{ doc } as unknown as History,
			{ year, craft: [3], people: [500] } as unknown as Moment
		)[0];
	expect(at(1490)).toMatchObject({ robbed: false, ruin: 0 });
	expect(at(1500)).toMatchObject({ robbed: true, ruin: 1 });
});

it('shows a siege before a city is stormed, a battle for a while, and then the mound over its dead', () => {
	const doc = {
		step: 10,
		monuments: [],
		wars: [{ battle: [1005, 0, 5000] }, { battle: [1005, 0, 500] }, { battle: [] }],
		disasters: [
			{ blow: 5, cell: 0, year: 1005 },
			{ blow: 0, cell: 0, year: 1005 }
		]
	};
	const siege = () => ({ from: 990 });
	const history = { doc, siege } as unknown as History;
	const at = (year: number) =>
		standing(history, { year, craft: [4] } as unknown as Moment).map(({ spot, what }) => [
			spot,
			what
		]);
	expect(at(990)).toEqual([]);
	expect(at(1000)).toEqual([['camps/0', CAMP]]);
	expect(at(1010)).toEqual([
		['battles/0', FIELD],
		['battles/1', FIELD]
	]);
	expect(at(1020)).toEqual([['battles/0', MOUND]]);
});

it('lays every kind of work out within the clearing it gets', () => {
	for (const what of [STONES, MOUND, TEMPLE, HARBOUR, LIBRARY, FORT])
		for (let reveres = 0; reveres < 8; reveres++)
			for (const form of what === TEMPLE || what === FORT ? [0, 1, 2, 3] : [0])
				for (const { x, y, up, size } of layout(what, 2, form, reveres, 17)) {
					expect(Math.hypot(x, y) + size[0] / 2).toBeLessThan(roomFor(what, form, reveres, false));
					expect(up).toBeGreaterThanOrEqual(0);
				}
});

it('keeps a camp clear of the woods, with its stone throwers on the side of the city', () => {
	const camp = layout(CAMP, 2, 1, 0, 17);
	for (const { x, y, size } of camp) expect(Math.hypot(x, y) + size[0] / 2).toBeLessThan(75);
	expect(camp.length).toBeGreaterThan(layout(CAMP, 2, 0, 0, 17).length);
});

it('lets bands of wanderers live in caves by turns, until they farm', () => {
	const now = (year: number, craft: number) =>
		({ year, craft: [craft, craft], people: [40, 0] }) as unknown as Moment;
	const lived = (craft: number) =>
		Array.from({ length: 50 }, (_, k) => caves(now(20 * k, craft), (cell) => cell === 0)).map(
			([cave, other]) => (expect(other).toBeUndefined(), Number(cave.what === LAIR))
		);
	const times = lived(0.5).reduce((a, b) => a + b, 0);
	expect(times).toBeGreaterThan(20);
	expect(times).toBeLessThan(45);
	expect(lived(1)).not.toContain(1);
	for (const what of [CAVE, LAIR])
		for (const { x, y } of layout(what, 2, 0, 0, 17)) expect(Math.hypot(x, y)).toBeLessThan(22);
});

it('builds a great work over generations, each form around the last', () => {
	const at = (year: number) => grown([1000, 1100, 1300], TEMPLE, year);
	expect(at(970)).toEqual({ form: -1, rise: 0 });
	expect(at(990)).toMatchObject({ form: -1 });
	expect(at(990).rise).toBeCloseTo(0.6);
	expect(at(1000)).toEqual({ form: 0, rise: 0 });
	expect(at(1265)).toMatchObject({ form: 1 });
	expect(at(1265).rise).toBeCloseTo(0.5);
	expect(at(9000)).toEqual({ form: 2, rise: 0 });
	expect(grown([1000, 1100, 1300, 1500], TEMPLE, 1600)).toEqual({ form: 3, rise: 0 });
});
