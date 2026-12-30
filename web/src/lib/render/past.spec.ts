import { expect, it } from 'vitest';
import type { History, Moment } from '#lib/data/history.ts';
import { builtFrom, burnt, traces } from './past.ts';

const moment = (people: number, craft: number, trees: number) =>
	({
		people: Float32Array.of(people),
		craft: Float32Array.of(craft),
		trees: Float32Array.of(trees)
	}) as unknown as Moment;

it('gives wanderers camps but no fields, and lets farmers fill the land and thin the woods', () => {
	const history = { first: moment(0, 0, 1e6), most: Float32Array.of(9000) };
	expect([...traces(moment(40, 0.5, 1e6), history)]).toEqual([
		expect.closeTo(-40 / 25 / 21),
		expect.closeTo(0.1),
		1,
		0
	]);
	const [few, , woods, hamlet] = traces(moment(500, 1.5, 1e6), history);
	const [more, , fewer, town] = traces(moment(8000, 5, 1e5), history);
	expect(few).toBeCloseTo(0.1);
	expect([woods, more]).toEqual([1, 1]);
	expect(town).toBeGreaterThan(hamlet);
	// The tiles hold three tenths of the land as fields; of the woods on the rest a seventh stands.
	expect(fewer).toBeCloseTo(0.1 / 0.7);
});

it('builds a place from its middle outwards', () => {
	expect(builtFrom(1, 0)).toBe(0);
	expect(builtFrom(0.7, 0)).toBe(1);
	expect(builtFrom(0.7 + 0.3 * 0.65, 9)).toBeCloseTo(0);
});

it('leaves a stormed city in ruins until it is rebuilt, and burns villages where land was won in war', () => {
	const history = {
		doc: {
			wars: [{ attacker: 1, defender: 0, with: [], against: [], from: 990, to: 1000 }],
			disasters: [{ blow: 5, cell: 0, year: 1000 }]
		}
	} as unknown as History;
	const at = (year: number, ...realm: number[]) =>
		({ year, realm: Int16Array.from(realm) }) as Moment;
	const [city, won, kept, joined] = burnt(history, at(1005, 1, 1, 1, 2), at(965, 0, 0, 1, 0));
	expect(city).toBeGreaterThan(0.5);
	expect([won, kept, joined]).toEqual([expect.closeTo(0.15), 0, 0]);
	expect([...burnt(history, at(1041, 1, 1), at(1001, 1, 1))]).toEqual([0, 0]);
});
