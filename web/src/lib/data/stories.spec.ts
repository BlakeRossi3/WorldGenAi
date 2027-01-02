import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CellMesh, RealmInfo, RulerInfo, WarInfo, WeddingInfo } from './contract.ts';
import { happenings } from './chronicle.ts';
import { History } from './history.ts';
import { byname, cause } from './names.ts';
import { retell, stories } from './stories.ts';
import type { Land } from './telling.ts';

const YEARS = 2000;
/** A land of ten by six cells, with sea along its west. */
const CELLS = 60;
const grid = (value: (c: number) => number) => Array.from({ length: CELLS }, (_, c) => value(c));
const mesh = {
	cellCount: CELLS,
	sites: grid(() => 0).flatMap((_, c) => [20 * (c % 10), 20 * Math.floor(c / 10)]),
	water: grid((c) => (c % 10 ? 0 : 1)),
	landform: grid((c) => c % 5),
	biome: grid((c) => c % 13),
	temperature: grid(() => 12),
	rainfall: grid(() => 700)
} as unknown as CellMesh;
const land = {
	map: { width: 200, height: 120, spacing: 20, kilometresPerUnit: 4 },
	rivers: [{ name: 'Lim', points: [60, 20, 1, 60, 60, 2, 20, 80, 3] }],
	ranges: [{ name: 'Orn Mountains', cells: [37, 38] }],
	volcanoes: [{ name: 'Mount Ash', cell: 27, active: true }]
} as unknown as Land;
const towns = new Map(
	grid((c) => c)
		.filter((c) => c % 3 === 1)
		.map((c) => [c, `T${'aeiou'[c % 5]}r${'klmnst'[c % 6]}a`])
);

const ruler = (name: string, from: number, more: Partial<RulerInfo> = {}): RulerInfo => ({
	...{ name, from, born: from - 30, kin: 1, gift: 0, faith: 0, rose: 0, death: 0, tax: 20 },
	...{ parent: -1, children: [], aim: 1, target: -1, sworn: 0, done: 0, by: -1, ...more }
});
const realm = (name: string, seat: number, rulers: RulerInfo[], more: Partial<RealmInfo> = {}) => ({
	...{ name, seat, rulers, folk: 0, founded: 100, parent: -1, reason: 8, ended: YEARS, fate: 0 },
	...{ by: -1, why: 8, order: 0, renown: 1, moves: [], ...more }
});
/** A history as the engine sends it. `held`: the realm that takes a cell, and when. */
const past = (doc: object, held: { cell: number; year: number; realm: number }[] = []) => {
	const all = {
		...{ years: YEARS, step: 10, frame: 100, realms: [], wars: [], weddings: [], bonds: [] },
		...{ revolts: [], leagues: [], decrees: [], monuments: [], mines: [], disasters: [] },
		...{ lakes: [], markets: [], discoveries: [], oxbows: [] },
		folks: [{ name: 'Orish', cell: 1, founded: 0, parent: -1 }],
		faiths: [{ name: 'Mo', reveres: 1, cell: 4, founded: 50, parent: -1, pilgrims: [0, 90] }],
		deltas: Array.from({ length: YEARS / 100 + 1 }, () => [0]),
		...doc
	};
	const two = (all: number[]) => [...all.map((n) => n % 256), ...all.map((n) => n >> 8)];
	const rows = grid((c) => c).flatMap((c) => held.filter((h) => h.cell === c));
	const counts = grid((c) => rows.filter((h) => h.cell === c).length);
	const ledger = [counts, rows.map((h) => h.year / 10), rows.map((h) => h.realm + 1)].flatMap(two);
	const none = two(counts.map(() => 0));
	// Fields come as the steps from frame to frame: here none but the first.
	const field = (byte: number) =>
		grid(() => 0).flatMap(() => [byte, ...new Array<number>(20).fill(0)]);
	const json = new TextEncoder().encode(JSON.stringify({ j: [all] }));
	const size = new Uint8Array(new Uint32Array([json.length]).buffer);
	const fields = [60, 75, 9, 0].flatMap(field);
	return new History(
		Uint8Array.from([...size, ...json, ...fields, ...ledger, ...none, ...none]).buffer,
		mesh
	);
};
const told = (doc: object, held?: Parameters<typeof past>[1]) =>
	stories(land, past(doc, held), towns);
const tul = realm('Tul', 7, [ruler('Ivo', 100)]);

it('tells of an oath that three rulers swore, from the one who swore it to the one who kept it', () => {
	const oath = { aim: 7, target: 1, faith: 0 };
	const line = [
		ruler('Una', 170, { death: 2, by: 1 }),
		ruler('Ana', 200, oath),
		ruler('Bor', 230, { ...oath, sworn: 1 }),
		ruler('Cas', 260, { ...oath, sworn: 2, done: 280 })
	];
	const ora = realm('Ora', 1, line, { ended: 400, fate: 1, by: 1 });
	const [story] = told({ realms: [ora, tul] });
	expect(story.hook).toMatch(/^Ana of Ora swore to win back .* 80 years( later)?\.$/);
	expect(story.chapters.map((c) => c.year)).toEqual([200, 200, 230, 280, YEARS]);
	expect(story.chapters[0].text).toMatch(
		/^Una rules Ora, .* is murdered\. Tul, .* is behind it\.$/
	);
	expect(story.chapters[2].text).toMatch(/Ana.* dies after 30 years.*Bor, their child, a warrior/);
	expect(story.chapters[3].text).toMatch(/^It is Cas, child of Bor, who keeps it\./);
	expect(story.tale).toMatch(/^They say/);
	expect(byname(past({ realms: [ora, tul] }).doc, 0, 3)).toBe('the Blessed');
});

it('tells of a throne taken by murder, and of nothing where nothing happened', () => {
	const knives = ['Ana', 'Bor', 'Cas'].map((name, k) =>
		ruler(name, 200 + 20 * k, { death: 2, by: 0, kin: 2 })
	);
	const ora = realm('Ora', 1, [...knives, ruler('Dag', 260, { kin: 3 })]);
	const [story, more] = told({ realms: [ora, tul] });
	expect(story.hook).toMatch(/three .*40 years|40 years, three/i);
	expect(story.chapters[1].text).toMatch(/Bor.* 20 years.* Cas, their sibling/);
	expect(story.chapters[2].text).toMatch(/Cas.* 20 years.* Dag, their cousin/);
	expect(more).toBeUndefined();
	expect(told({ realms: [realm('Ora', 1, [ruler('Ana', 200)])] })).toEqual([]);
});

it('does not say that a vassal its lord took in had no heir', () => {
	const line = Array.from({ length: 30 }, (_, k) =>
		ruler(`A${k}`, 100 + 10 * k, k === 29 ? { death: 4 } : {})
	);
	const ora = realm('Ora', 1, line, { ended: 400, fate: 3, by: 1 });
	const weddings = [{ year: 380, realm: 0, ruler: 27, child: 0, to: 1 }];
	line[27].children = [10, 40];
	const history = past({ realms: [ora, tul], weddings });
	expect(stories(land, history, towns)).toEqual([]);
	const end = happenings(history, history.first).find((h) => h.year === 400)!;
	expect(end.text).toBe('Ora, which has long paid tribute to Tul, becomes a part of it');
	line[29].death = 0;
	const [story] = told({ realms: [ora, tul], weddings });
	expect(story.chapters.some((c) => c.text.includes('no heir is left'))).toBe(true);
});

/** A history in which things happen as the dice fall, fought and murdered enough for every kind of story. */
function chance(seed: number): [doc: object, held: Parameters<typeof past>[1]] {
	let state = seed;
	const dice = (n: number) => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return Math.floor((state / 2 ** 32) * n);
	};
	/** Why people rise, and why realms fight. */
	const rise = () => [7, 8, 10, 11, 15][dice(5)];
	const fight = () => [1, 2, 3, 4, 5, 6, 7, 11, 13, 14, 18][dice(11)];
	const names = 'Ana Bor Cas Dag Eli Fen Gor Hul Ivo Jas'.split(' ');
	const dry = () => 10 * dice(6) + 1 + dice(9);
	const realms: (RealmInfo & { rulers: RulerInfo[] })[] = [];
	const held: { cell: number; year: number; realm: number }[] = [];
	const owner = grid(() => -1);
	const take = (cell: number, realm: number, year: number) => {
		if (owner[cell] !== realm) held.push({ cell, year, realm });
		owner[cell] = realm;
	};
	const found = (cell: number, year: number, parent: number) => {
		const line = [ruler(names[dice(10)], year, { kin: 0, gift: dice(4) })];
		const order = +!dice(3);
		const more = { founded: year, parent, reason: rise(), order, renown: dice(11) };
		realms.push(
			realm(`R${'aeiou'[dice(5)]}${'lmnrst'[dice(6)]}${realms.length}`, cell, line, more)
		);
		take(cell, realms.length - 1, year);
	};
	const wars: WarInfo[] = [];
	const weddings: WeddingInfo[] = [];
	const [revolts, decrees, monuments, disasters] = [[], [], [], []] as object[][];
	for (let k = 0; k < 5; k++) found(1 + 11 * k, 100, -1);
	for (let year = 110; year < YEARS; year += 10) {
		for (const [id, r] of realms.entries()) {
			if (r.ended < YEARS) continue;
			const [last, k] = [r.rulers.at(-1)!, r.rulers.length - 1];
			if (!dice(3)) {
				last.death = dice(4);
				last.by = last.death === 2 ? id : dice(realms.length);
				const aim = dice(3) ? last.aim : dice(10);
				const kept = aim === last.aim && !last.done;
				const target = kept ? last.target : dice(realms.length);
				r.rulers.push(
					ruler(names[dice(10)], year, {
						...{ born: year - dice(50), kin: r.order ? 4 : dice(4), gift: dice(4), aim, target },
						...{ sworn: kept ? last.sworn + 1 : 0, done: dice(2) ? year + 10 : 0, parent: k },
						...{ children: [20, 50], rose: rise() }
					})
				);
			}
			const foe = dice(realms.length);
			if (foe !== id && realms[foe].ended === YEARS) {
				if (!dice(6) && last.children.length)
					weddings.push({ year, realm: id, ruler: k, child: 0, to: foe });
				if (!dice(4)) {
					const [to, dead, at] = [Math.min(YEARS, year + dice(60)), dice(30000), dry()];
					const [broken, hired] = [!dice(3), dice(2000)];
					wars.push({
						...{ attacker: id, defender: foe, from: year, to, reason: fight(), broken, hired },
						...{ won: dice(40) - 10, dead, battle: dice(2) ? [year, at, dead >> 2] : [], since: 0 },
						...{ with: [], against: dice(2) ? [dice(realms.length)] : [], wrong: dice(9) },
						over: [realms[foe].seat, dice(13)]
					});
					take(realms[foe].seat, id, year);
					if (dice(2)) disasters.push({ year, cell: realms[foe].seat, blow: 5, dead: dead >> 3 });
					if (!dice(3)) {
						const fate = 1 + dice(3);
						Object.assign(realms[foe], { ended: year, fate, by: id, why: rise() });
						owner.forEach((o, c) => o === foe && take(c, id, year));
					}
				}
			}
			for (let n = 0; n < 2; n++) if (owner[dry()] < 0) take(dry(), id, year);
			if (!dice(9)) {
				const what = [0, 1, 2, 7, 8][dice(5)];
				const raised = what === 2 ? [year + 100] : [];
				monuments.push({ what, year, cell: r.seat, realm: id, ruler: k, robbed: 0, raised });
			}
			if (!dice(20)) decrees.push({ what: 0, year, realm: id, ruler: k });
			if (!dice(20)) revolts.push({ year, cell: r.seat, realm: id, reason: rise(), dead: 50 });
		}
		if (!dice(3)) disasters.push({ year, cell: dry(), blow: dice(9), dead: dice(9000) });
		if (!dice(8)) disasters.push({ year, cell: 27, blow: 1, dead: dice(9000) });
		const cell = dry();
		if (owner[cell] >= 0) found(cell, year, owner[cell]);
	}
	const faiths = [4, 15, 26].map((cell, k) => ({
		...{ name: `Mo${'nrt'[k]}`, reveres: k, cell, founded: 60, parent: k - 1 },
		pilgrims: Array.from({ length: 21 }, () => dice(9000))
	}));
	faiths.forEach(({ cell }) =>
		monuments.push({ what: 2, year: 300, cell, realm: 0, ruler: 0, robbed: 0, raised: [500] })
	);
	const mines = [13, 24].map((cell, k) => ({
		...{ cell, metal: 2 + 2 * k, opened: 300, closed: k ? YEARS : 1500, tonnes: 900 }
	}));
	const lakes = [{ cell: 38, from: 800, to: 1000, dead: 0, homeless: 900, lava: !dice(2) }];
	const markets = [
		{ cell: 12, from: 400, to: YEARS, good: 5, port: true, silted: 0, bought: 1 },
		{ cell: 23, from: 400, to: 900, good: 3, port: false, silted: 0, bought: 1 }
	];
	const leagues = [{ from: 700, to: 900, realms: realms.flatMap((r, i) => (r.order ? [i] : [])) }];
	return [
		{
			...{ realms, wars, weddings, revolts, decrees, monuments, disasters },
			...{ faiths, mines, lakes, markets, leagues }
		},
		held.sort((a, b) => a.year - b.year)
	];
}

describe('whatever happened', () => {
	const worlds = Array.from({ length: 20 }, (_, seed) => told(...chance(seed + 1)));

	it('has several stories, and tells them the same way each time', () => {
		for (const world of worlds) expect(world.length).toBeGreaterThan(2);
		expect(told(...chance(1))).toEqual(worlds[0]);
	});

	it('leaves no gap in a sentence, keeps to the years, and fits a phone and the retelling', () => {
		for (const { title, hook, chapters, tale } of worlds.flat()) {
			const all = [title, hook, tale, ...chapters.flatMap((c) => [c.title, c.text])];
			expect(all.join('\n')).not.toMatch(/undefined|NaN|null|%s|\[object| {2}|\.\.| [.,]|^$/m);
			for (const text of all.slice(1)) expect(text).toMatch(/^[\p{Lu}\d]/u);
			for (const { text } of chapters) expect(text).toMatch(/\.$/);
			expect(tale).toMatch(/^They say/);
			const when = chapters.map((c) => c.year);
			expect(when).toEqual(when.toSorted((a, b) => a - b));
			expect(chapters.length).toBeGreaterThan(2);
			expect(chapters.length).toBeLessThan(9);
			expect(Math.max(...chapters.map((c) => c.text.length))).toBeLessThan(400);
		}
	});

	it('does not say two things in the same words within a story', () => {
		let [said, again] = [0, 0];
		for (const { chapters } of worlds.flat()) {
			const seen = new Set<string>();
			for (const { text } of chapters)
				for (const sentence of text.split(/(?<=[.:]) /)) {
					// What is left of a sentence without its names and numbers.
					const words = sentence.replace(/\p{Lu}[\p{L}\d’]*|\d[\d,.]*/gu, '_');
					said++;
					if (words.length > 20 && seen.has(words)) again++;
					seen.add(words);
				}
		}
		expect(again / said).toBeLessThan(0.02);
	});
});

it('says why a war was begun, also for a ruler who had no faith when they came to rule', () => {
	const history = past({ realms: [realm('Ora', 1, [ruler('Ana', 200, { faith: -1 })]), tul] });
	const war = { attacker: 0, defender: 1, from: 210, reason: 4 } as WarInfo;
	expect(cause(history, war)).toBe('to spread their faith');
});

afterEach(() => vi.unstubAllGlobals());
it('takes other words for a story only when the server has them for every chapter', async () => {
	const chapters = [1, 2].map((year) => ({ title: 'War', text: 'They fight.', year, cell: 0 }));
	const story = { title: 'A War', hook: 'There was a war.', chapters, tale: 'They say.' };
	const better = { chapters: ['Swords.', 'Fire.'], tale: 'They say more.' };
	const ask = vi.fn<typeof fetch>();
	vi.stubGlobal('fetch', ask);
	ask.mockResolvedValueOnce(Response.json(better));
	expect(await retell(story)).toEqual(better);
	expect(ask.mock.calls[0][1]!.body).toContain('{"title":"War","text":"They fight."}'); // nothing else of a chapter
	ask.mockResolvedValueOnce(Response.json({ ...better, chapters: ['Swords.'] }));
	ask.mockResolvedValueOnce(new Response(null, { status: 204 }));
	ask.mockResolvedValueOnce(new Response(null, { status: 500 }));
	ask.mockRejectedValueOnce(new TypeError('no network'));
	for (let i = 0; i < 4; i++) expect(await retell(story)).toBeNull();
});
