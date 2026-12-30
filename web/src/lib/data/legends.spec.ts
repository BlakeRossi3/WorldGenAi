import { expect, it } from 'vitest';
import type { History } from './history.ts';
import { legends } from './legends.ts';

/** A history of two cells 10 units apart and one far off, where `lived` says who stayed. */
const past = (lived: () => boolean, more: object) =>
	({
		dawn: 0,
		mesh: { sites: [0, 0, 10, 0, 500, 0] },
		doc: { disasters: [], lakes: [], wars: [], monuments: [], realms: [], ...more },
		lived,
		craftAt: () => 4
	}) as unknown as History;
const eruptions = (...years: number[]) => ({
	disasters: years.map((year) => ({ blow: 1, year, cell: 1, dead: 40 }))
});
const eruption = eruptions(1000);

it('tells of what happened once those who saw it are long gone, near by, and as long as people stay', () => {
	const stayed = past(() => true, eruption);
	expect(legends(stayed, 0, 1100)).toEqual([]);
	expect(legends(stayed, 2, 2000)).toEqual([]);
	expect(legends(stayed, 0, 2000)[0].truth).toBe('In 1000 a volcano erupted: 40 dead');
	expect(
		legends(
			past(() => false, eruption),
			0,
			2000
		)
	).toEqual([]);
});

it('tells one tale of a kind', () => {
	const tales = legends(
		past(() => true, eruptions(1000, 1002, 1004, 1006)),
		0,
		2000,
		9
	);
	expect(tales.length).toBe(1);
});

it('hears bells under a lake while it is there, and tells the greatest tale first', () => {
	const lakes = [{ cell: 0, from: 1000, to: 1900, dead: 0, homeless: 60 }];
	const history = past(() => true, { ...eruption, lakes });
	expect(legends(history, 0, 1800)[0].tale).toContain('bells');
	expect(legends(history, 0, 1900).some(({ tale }) => tale.includes('bells'))).toBe(false);
});
