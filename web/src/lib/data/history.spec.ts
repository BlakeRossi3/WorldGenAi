import { describe, expect, it } from 'vitest';
import type { CellMesh, HistoryDocument } from './contract.ts';
import { happenings, news, told } from './chronicle.ts';
import {
	ages,
	count,
	dated,
	History,
	hues,
	placeOf,
	seatOf,
	trades,
	yearAt,
	walls
} from './history.ts';
import { cause, outcome } from './names.ts';

/** A world of two cells over 200 years: the second is settled, comes to farm, and is ruled from year 150. */
const history = () => {
	const ruler = { name: 'Ana', from: 150, gift: 0, faith: -1, rose: 0 };
	const doc = {
		years: 200,
		frame: 100,
		step: 10,
		realms: [
			{
				name: 'Ora',
				seat: 1,
				founded: 150,
				ended: 200,
				parent: -1,
				fate: 0,
				moves: [{ year: 180, cell: 2, reason: 17 }],
				rulers: [ruler]
			}
		],
		wars: [
			{
				...{
					attacker: 0,
					defender: 0,
					from: 160,
					to: 170,
					reason: 2,
					won: 0,
					dead: 900,
					battle: []
				},
				...{ with: [], against: [] }
			}
		],
		bonds: [],
		revolts: [],
		leagues: [],
		decrees: [],
		faiths: [],
		folks: [],
		discoveries: [],
		monuments: [],
		lakes: [],
		markets: [],
		routes: [],
		mines: [],
		deltas: [[0.3], [0.7], [1]],
		disasters: []
	} as unknown as HistoryDocument;
	const json = new TextEncoder().encode(JSON.stringify({ j: [doc] }));
	const people = [0, 0, 0, 8, 8, 240]; // 0 0 0, 8 16 0
	const craft = [0, 0, 0, 0, 25, 0];
	const trees = [100, 0, 0, 100, 206, 0]; // the second: 100 50 50
	const bound = [0, 0, 0, 0, 0, 40];
	const rules = [0, 1, 0, 0, 15, 0, 1, 0];
	const [beliefs, tongues] = [
		[0, 0, 0, 0],
		[0, 0, 0, 0]
	];
	const length = [...new Uint8Array(new Uint32Array([json.length]).buffer)];
	const file = Uint8Array.from([
		...length,
		...json,
		...people,
		...craft,
		...trees,
		...bound,
		...rules,
		...beliefs,
		...tongues
	]);
	return new History(file.buffer, { cellCount: 2 } as CellMesh);
};

describe('History', () => {
	it('tells who lived where, between frames too, and whose the land was', () => {
		const h = history();
		expect([...h.at(0).people]).toEqual([0, 100]);
		expect([...h.at(100).people]).toEqual([0, 400]);
		expect([...h.at(50).craft]).toEqual([0, 0.5]);
		expect([...h.at(200).trees]).toEqual([4e6, 1e6]);
		expect(h.at(200).bound[1]).toBeCloseTo(0.4);
		expect([...h.at(140).realm]).toEqual([-1, -1]);
		expect([...h.at(150).realm]).toEqual([-1, 0]);
		expect(h.ages).toEqual([0, 100]);
		expect(h.dawn).toBe(140);
		expect(h.at(50).deltas).toEqual([0.5]);
	});

	it('knows who won a battle by who holds the field after it', () => {
		const h = history();
		const war = (attacker: number, defender: number, year: number) => ({
			...h.doc.wars[0],
			...{ attacker, defender, battle: [year, 1, 500] }
		});
		expect(h.owners(1, 155)).toEqual([-1, 0]);
		expect(h.victor(war(0, 7, 155))).toEqual([0, 7]); // taken
		expect(h.victor(war(7, 0, 165))).toEqual([0, 7]); // held
	});

	it('says which town and which good a war over trade was about, and who has the tolls after it', () => {
		const h = history();
		const war = { ...h.doc.wars[0], reason: 14, over: [1, 4], won: 1 };
		expect(cause(h, war, () => ' at Ora')).toBe(
			'to take the market town at Ora that takes toll on the copper they buy'
		);
		expect(outcome(h, war)).toBe(
			'After ten years of war Ora has won a little land, and the tolls with it, and 900 people are dead.'
		);
		expect(outcome(h, { ...war, won: 0 })).not.toContain('tolls');
	});

	it('counts the land of each realm and all the people', () => {
		expect([...history().held([100, 150, 200])].slice(0, 3)).toEqual([0, 1, 1]);
		expect(history().alive().map(Math.round)).toEqual([100, 400, 0]);
	});

	it('names who began a war, and why', () => {
		const h = history();
		const all = happenings(h, h.first);
		expect(news(all, h.ages, 165)).toMatchObject({
			text: 'Ana of Ora attacks Ora to take its woods'
		});
		expect(told(all, 0, 200, 9, 0).map((e) => e.year)).toEqual([150, 160, 180]);
		expect(told(all, 0, 200, 9, 0)[2].text).toBe(
			'Ana moves the capital of Ora to another town, out of the reach of enemies'
		);
		expect([170, 190].map((year) => seatOf(h.doc.realms[0], year))).toEqual([1, 2]);
		expect(told(all, 0, 200, 1)).toHaveLength(1);
	});
});

it('counts years from the first realm, gives those before it little of the slider, and finds the way back', () => {
	const h = { dawn: 6000, doc: { years: 10000, step: 10 } as HistoryDocument };
	expect([6003, 5500].map((year) => dated(h, year))).toEqual(['3', '500 before the realms']);
	expect(yearAt(h, 0)).toBe(0);
	expect(yearAt(h, 0.15)).toBe(6000);
	expect(yearAt(h, 1)).toBe(10000);
	for (const year of [0, 1230, 6000, 7770, 10000]) expect(yearAt(h, placeOf(h, year))).toBe(year);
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

it('gives neighbours of the same time different colours, and may use one again far away or later', () => {
	const sites = [0, 0, 10, 0, 1000, 0];
	const realms = Array.from({ length: 14 }, (_, k) => ({ seat: k % 2, founded: 0, ended: 500 }));
	expect(new Set(hues(realms.slice(0, 13), sites)).size).toBe(13);
	const far = hues([...realms.slice(0, 13), { seat: 2, founded: 0, ended: 500 }], sites);
	expect(far[13]).toBeLessThan(13);
	const [a, b, c] = hues(
		[realms[0], realms[1], { seat: 1, founded: 600, ended: 700 }].map((r) => r),
		sites
	);
	expect(a).not.toBe(b);
	expect(c).toBe(2);
});

describe('ages', () => {
	it('has the lives that are known of foragers and farmers', () => {
		expect(ages(0, false).grown).toBe(57); // of a hundred born, 57 live to 15 (Gurven and Kaplan)
		expect(ages(3, true).grown).toBeLessThan(ages(3, false).grown);
		expect(ages(3, false).children).toBeGreaterThan(30);
		expect(ages(3, false).elders).toBeGreaterThan(3);
	});
});

it('walls towns that war has come near, or whose ruler built walls', () => {
	const doc = {
		realms: [
			{ seat: 1, moves: [{ year: 180, cell: 2 }] },
			{ seat: 3, moves: [] }
		],
		wars: [{ attacker: 0, defender: 0, with: [], against: [], from: 160 }],
		markets: [{ cell: 4 }, { cell: 5 }],
		monuments: [
			{ what: 3, cell: 1, year: 150 },
			{ what: 0, cell: 3, year: 150 }
		],
		disasters: [{ blow: 5, cell: 5, year: 200 }]
	} as unknown as HistoryDocument;
	expect([...walls(doc)].sort()).toEqual([
		[1, 150],
		[2, Infinity],
		[3, Infinity],
		[4, Infinity],
		[5, 210]
	]);
});
