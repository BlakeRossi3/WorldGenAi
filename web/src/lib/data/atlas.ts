import type { WorldDocument } from './contract.ts';
import { dated, inTown, rulerOf, seatOf, type History, type Moment } from './history.ts';
import type { Town } from './world.ts';

/*
 * What the atlas lists (WEB-003), as it is in the year told: nations, towns, and sights worth going to.
 */

/** Where a line of a list takes you: map units; how close, metres a pixel; or a spot, as loadSpot takes it. */
export interface Way {
	x: number;
	y: number;
	mpp: number;
	spot?: string;
}

export interface Nation {
	id: number;
	name: string;
	/** Who rules it, or did last. */
	ruler: string;
	people: number;
	cells: number;
	founded: number;
	ended: number;
	/** Whether it stands in the year told. */
	stands: boolean;
	/** The nations it is at war with. */
	foes: string[];
	seat: number;
}

/** The nations of the year told, and those of the past. */
export function nations(history: History, now: Moment): Nation[] {
	const { realms } = history.doc;
	const [people, cells] = [new Float64Array(realms.length), new Uint32Array(realms.length)];
	now.realm.forEach((r, c) => {
		if (r >= 0) [people[r], cells[r]] = [people[r] + now.people[c], cells[r] + 1];
	});
	const foes = realms.map(() => new Set<string>());
	for (const w of history.wars(now.year)) {
		const [ours, theirs] = [
			[w.attacker, ...w.with],
			[w.defender, ...w.against]
		];
		for (const a of ours)
			for (const b of theirs) {
				foes[a].add(realms[b].name);
				foes[b].add(realms[a].name);
			}
	}
	return realms.flatMap((realm, id) => {
		if (realm.founded > now.year) return [];
		const at = Math.min(now.year, realm.ended);
		return {
			...{ id, name: realm.name, founded: realm.founded, ended: realm.ended },
			...{ ruler: rulerOf(realm, at).name, seat: seatOf(realm, at) },
			...{ people: people[id], cells: cells[id], stands: cells[id] > 0, foes: [...foes[id]] }
		};
	});
}

export interface City {
	name: string;
	cell: number;
	x: number;
	y: number;
	people: number;
	/** The nation it belongs to, or -1. */
	realm: number;
	/** Whether that is ruled from here. */
	capital: boolean;
	port: boolean;
	/** The good its market lives off, or -1. */
	good: number;
	walled: boolean;
}

/** The towns of the year told. */
export function cities(history: History, now: Moment, towns: Map<number, Town>): City[] {
	const { realms, markets } = history.doc;
	const { year } = now;
	return [...towns].flatMap(([cell, { name, x, y }]) => {
		if (!inTown(now, cell)) return [];
		const realm = now.realm[cell];
		const market = markets.find((m) => m.cell === cell && m.from <= year && year <= m.to);
		return {
			...{ name, cell, x, y, realm, people: now.people[cell] },
			capital: realm >= 0 && seatOf(realms[realm], year) === cell,
			port: market?.port ?? false,
			good: market?.good ?? -1,
			walled: (history.walls.get(cell) ?? Infinity) <= year
		};
	});
}

/** What works are called in a list, by the contract's numbers, and the greater forms of temples and forts; '' for those that aren't sights. */
const CALLED = [
	'Standing stones',
	'Burial mound',
	'Temple',
	'',
	'',
	'',
	'Harbour light',
	'Library',
	'Wooden fort'
];
const GREAT: Record<number, string[]> = {
	2: ['Stone temple', 'High temple', 'Grand temple'],
	8: ['Stone castle', 'Castle of two wards', 'Great castle']
};

/** The kinds of sights there are, as they are listed. */
export const SIGHTS = [
	'Castles',
	'Temples',
	'Monuments',
	'Battlefields',
	'Volcanoes',
	'Mountains',
	'Lakes and seas'
] as const;

export interface Sight extends Way {
	kind: (typeof SIGHTS)[number];
	name: string;
	/** What there is to know of it. */
	about: string;
	/** How far up the list it belongs, among its kind. */
	worth: number;
}

/** What there is to see in the year told; `near`: says of a cell which town it lies near. `summits`: as loadSummits gives them. */
export function sights(
	{ mesh, ranges, volcanoes, waters }: WorldDocument,
	history: History,
	now: Moment,
	near: (cell: number) => string,
	summits: number[][]
): Sight[] {
	const { monuments, realms, wars } = history.doc;
	const { year } = now;
	const at = (cell: number, mpp: number) => ({
		x: mesh.sites[2 * cell],
		y: mesh.sites[2 * cell + 1],
		mpp
	});
	const works = monuments.flatMap((m, k): Sight[] => {
		if (m.year > year || !CALLED[m.what]) return [];
		const form = m.raised.filter((done) => done <= year).length;
		const gone = m.robbed > 0 && m.robbed <= year;
		return [
			{
				...at(m.cell, 0.4),
				spot: `works/${k}`,
				kind: m.what === 8 ? 'Castles' : m.what === 2 ? 'Temples' : 'Monuments',
				name: (form ? GREAT[m.what][form - 1] : CALLED[m.what]) + near(m.cell),
				about: `built in ${dated(history, m.year)} by ${realms[m.realm].rulers[m.ruler].name} of ${realms[m.realm].name}${gone ? ', its stones since carried off' : ''}`,
				worth: 1e5 * (form - Number(gone)) + m.year
			}
		];
	});
	const fields = wars.flatMap((war, k): Sight[] => {
		const [when, cell, dead] = war.battle;
		if (!(dead > 1000) || when > year) return [];
		const [won, lost] = history.victor(war);
		return [
			{
				...at(cell, 0.4),
				spot: `battles/${k}`,
				kind: 'Battlefields',
				name: `Battle${near(cell) || ` of ${realms[won].name} and ${realms[lost].name}`}`,
				about: `${realms[won].name} beat ${realms[lost].name}`,
				worth: dead
			}
		];
	});
	const [peaks, cones] = [summits.slice(0, ranges.length), summits.slice(ranges.length)];
	const high = (cell: number, top: number[] | undefined, mpp: number) =>
		top ? { x: top[0], y: top[1], mpp } : at(cell, mpp);
	const metres = (top?: number[]) => (top ? `${Math.round(top[2]).toLocaleString('en-US')} m` : '');
	return [
		...works,
		...fields,
		...volcanoes.map((v, k): Sight => ({
			...high(v.cell, cones[k], 12),
			kind: 'Volcanoes',
			name: v.name,
			about: [metres(cones[k]), v.active ? 'can still erupt' : 'asleep for good']
				.filter(Boolean)
				.join(', '),
			worth: 1e5 * Number(v.active) + (cones[k]?.[2] ?? 0)
		})),
		...ranges.map((r, k): Sight => ({
			...high(r.peak, peaks[k], 12),
			kind: 'Mountains',
			name: r.peakName,
			about: `${[metres(peaks[k]), `highest of the ${r.name}`].filter(Boolean).join(', ')}`,
			worth: peaks[k]?.[2] ?? 0
		})),
		...waters.map((w): Sight => ({
			...at(w.cells[Math.floor(w.cells.length / 2)], 300),
			kind: 'Lakes and seas',
			name: w.name,
			about: `${(Math.round((w.size * CELL) / 100) * 100 || w.size * CELL).toLocaleString('en-US')} km²`,
			worth: w.size
		}))
	].sort((a, b) => b.worth - a.worth);
}
/** Square kilometres of a cell, on average. */
export const CELL = 228;
