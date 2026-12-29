import { describe, expect, it } from 'vitest';
import type { CellMesh, HistoryDocument } from './contract.ts';
import { count, History, news, placeOf, trades, yearAt } from './history.ts';

/** A world of two cells over 200 years: the second is settled, comes to farm, and is ruled from year 150. */
const history = () => {
	const ruler = { name: 'Ana', from: 150, gift: 0, faith: -1, rose: 0 };
	const doc = {
		years: 200,
		frame: 100,
		step: 10,
		realms: [{ name: 'Ora', founded: 150, ended: 200, parent: -1, fate: 0, rulers: [ruler] }],
		wars: [{ attacker: 0, defender: 0, from: 160, to: 170, reason: 2, won: 0, dead: 9 }],
		faiths: [],
		mines: [],
		disasters: []
	} as unknown as HistoryDocument;
	const json = new TextEncoder().encode(JSON.stringify(doc));
	const people = [0, 0, 0, 10, 10, 236]; // 0 0 0, 10 20 0
	const craft = [0, 0, 0, 0, 25, 0];
	const trees = [100, 0, 0, 100, 206, 0]; // the second: 100 50 50
	const rules = [0, 1, 0, 0, 15, 0, 1, 0];
	const beliefs = [0, 0, 0, 0];
	const length = [...new Uint8Array(new Uint32Array([json.length]).buffer)];
	const file = Uint8Array.from([
		...length,
		...json,
		...people,
		...craft,
		...trees,
		...rules,
		...beliefs
	]);
	return new History(file.buffer, { cellCount: 2 } as CellMesh);
};

describe('History', () => {
	it('tells who lived where, between frames too, and whose the land was', () => {
		const h = history();
		expect([...h.at(0).people]).toEqual([0, 64]);
		expect([...h.at(100).people]).toEqual([0, 256]);
		expect([...h.at(50).craft]).toEqual([0, 0.5]);
		expect([...h.at(200).trees]).toEqual([4e6, 1e6]);
		expect([...h.at(140).realm]).toEqual([-1, -1]);
		expect([...h.at(150).realm]).toEqual([-1, 0]);
		expect(h.ages).toEqual([0, 100]);
	});

	it('names who began a war, and why', () => {
		expect(news(history(), 165)).toBe('Ana of Ora attacks Ora for timber');
	});
});

it('gives each age the same share of the slider, and finds the way back', () => {
	const h = { ages: [0, 3000, 5000], doc: { years: 10000, step: 10 } as HistoryDocument };
	expect(yearAt(h, 0)).toBe(0);
	expect(yearAt(h, 1 / 3)).toBe(3000);
	expect(yearAt(h, 1)).toBe(10000);
	for (const year of [0, 1230, 3000, 4990, 7770, 10000])
		expect(yearAt(h, placeOf(h, year))).toBe(year);
});

it('finds work for about a hundred of a hundred people, fewer of them farmers as crafts advance', () => {
	const farm = [1, 2, 3, 4, 5].map((craft) => {
		const all = trades(craft, false, 2);
		expect(Math.abs(all.reduce((sum, [, n]) => sum + n, 0) - 100)).toBeLessThan(4);
		return all.find(([what]) => what === 'farm')![1];
	});
	expect(farm).toEqual([...farm].sort((a, b) => b - a));
});

it('writes numbers as people say them', () => {
	expect([7, 4193, 1_234_567, 7.23e9].map(count)).toEqual([
		'7',
		'4,190',
		'1.23 million',
		'7.23 billion'
	]);
});
