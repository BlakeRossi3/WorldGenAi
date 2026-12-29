import { expect, it } from 'vitest';
import type { Moment } from '#lib/data/history.ts';
import { builtFrom, traces } from './past.ts';

const moment = (people: number, craft: number, trees: number) =>
	({
		people: Float32Array.of(people),
		craft: Float32Array.of(craft),
		trees: Float32Array.of(trees)
	}) as unknown as Moment;

it('gives wanderers camps but no fields, and lets farmers fill the land and thin the woods', () => {
	const first = moment(0, 0, 1e6);
	expect([...traces(moment(40, 0.5, 1e6), first)]).toEqual([
		expect.closeTo(-40 / 25 / 14),
		expect.closeTo(0.1),
		1,
		0
	]);
	const [few, , woods, hamlet] = traces(moment(500, 1.5, 1e6), first);
	const [more, , fewer, town] = traces(moment(8000, 5, 1e5), first);
	expect(few).toBeCloseTo(0.1);
	expect([woods, more]).toEqual([1, 1]);
	expect(town).toBeGreaterThan(hamlet);
	// Fields took half the land; of the woods on the rest a fifth stands.
	expect(fewer).toBeCloseTo(0.1 / (1 - (8000 * 1.4) / 22800));
});

it('builds a place from its middle outwards', () => {
	expect(builtFrom(1, 0)).toBe(0);
	expect(builtFrom(0.7, 0)).toBe(1);
	expect(builtFrom(0.7 + 0.3 * 0.65, 9)).toBeCloseTo(0);
});
