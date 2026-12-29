import { describe, expect, it } from 'vitest';
import type { RulerInfo } from './contract.ts';
import { houses } from './house.ts';

describe('houses', () => {
	const ruler = (from: number, born: number, kin: number, parent: number, children: number[]) =>
		({ from, born, kin, parent, children }) as Partial<RulerInfo> as RulerInfo;
	// The first has four children: one dies at once, one marries out, one rules after them, one is born last; then a new house.
	const rulers = [
		ruler(100, 70, 0, -1, [22, 0, 25, 60, 27, 40, 33, 50]),
		ruler(120, 97, 1, 0, []),
		ruler(137, 100, 0, -1, [])
	];
	const wedding = { year: 115, realm: 0, ruler: 0, child: 1, to: 5 };

	it('has heirs under their parents, those who married out, and a count of the rest', () => {
		const [latest, first] = houses({ rulers }, [wedding], 200);
		expect(latest.first).toBe(2);
		const [founder] = first.members;
		expect(founder.children.map(({ ruler, born, wed }) => [ruler, born, wed?.to])).toEqual([
			[-1, 95, 5],
			[1, 97, undefined]
		]);
		expect([founder.others, founder.young]).toEqual([2, 1]);
	});

	it('knows only what has happened by the year shown', () => {
		const [{ members }] = houses({ rulers }, [wedding], 100);
		expect(members[0]).toMatchObject({ children: [], others: 3, young: 1 });
	});
});
