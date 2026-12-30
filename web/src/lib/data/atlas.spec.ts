import { describe, expect, it } from 'vitest';
import { cities, nations, sights } from './atlas.ts';
import type { WorldDocument } from './contract.ts';
import type { History, Moment } from './history.ts';

const ruler = (name: string) => ({ name, from: 0, epithet: '' });
const realm = (name: string, seat: number, founded: number, ended: number) => ({
	...{ name, seat, founded, ended, moves: [], rulers: [ruler(`${name}a`)] }
});
const history = {
	doc: {
		realms: [realm('Ora', 0, 100, 500), realm('Una', 2, 200, 500), realm('Lost', 1, 50, 150)],
		markets: [{ cell: 1, from: 200, to: 400, good: 3, port: true }],
		monuments: [
			{ year: 120, cell: 0, realm: 0, ruler: 0, what: 8, robbed: 0, raised: [200, 400] },
			{ year: 450, cell: 1, realm: 0, ruler: 0, what: 2, robbed: 0, raised: [] }
		],
		wars: [
			{ attacker: 0, defender: 1, with: [], against: [], battle: [250, 1, 2000] },
			{ attacker: 0, defender: 1, with: [], against: [], battle: [350, 1, 2000] }
		]
	},
	dawn: 0,
	walls: new Map([[0, 150]]),
	wars: () => [{ attacker: 0, defender: 1, with: [], against: [] }],
	victor: () => [1, 0]
} as unknown as History;
const now = {
	year: 300,
	people: Float64Array.from([5000, 900, 8000, 9000]),
	craft: Float64Array.from([4, 3, 3, 0]),
	realm: Int16Array.from([0, 0, 1, -1])
} as unknown as Moment;

describe('the atlas', () => {
	it('lists nations with their people, land and foes, and those that fell', () => {
		expect(nations(history, now).map((n) => [n.name, n.people, n.cells, n.stands, n.foes])).toEqual(
			[
				['Ora', 5900, 2, true, ['Una']],
				['Una', 8000, 1, true, ['Ora']],
				['Lost', 0, 0, false, []]
			]
		);
	});

	it('lists the towns of the year, not places still of campfires', () => {
		const towns = new Map(
			[0, 1, 3].map((c) => [c, { name: `T${c}`, kind: 1, x: c, y: 0, cell: c }])
		);
		expect(
			cities(history, now, towns).map((c) => [c.name, c.capital, c.port, c.good, c.walled])
		).toEqual([
			['T0', true, false, -1, true],
			['T1', false, true, 3, false]
		]);
	});

	it('lists only the sights there are in the year, as they stand then', () => {
		const world = {
			mesh: { sites: [0, 0, 1, 1, 2, 2, 3, 3] },
			...{ ranges: [], volcanoes: [], waters: [] }
		} as unknown as WorldDocument;
		expect(
			sights(world, history, now, () => ' at T', []).map((s) => [s.kind, s.name, s.spot])
		).toEqual([
			['Castles', 'Stone castle at T', 'works/0'],
			['Battlefields', 'Battle at T', 'battles/0']
		]);
	});
});
