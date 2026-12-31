import { afterEach, expect, it, vi } from 'vitest';
import type { HistoryDocument, RulerInfo, WarInfo } from './contract.ts';
import type { History } from './history.ts';
import { byname, cause } from './names.ts';
import { retell, stories } from './stories.ts';

const ruler = (name: string, from: number, more: Partial<RulerInfo> = {}) => ({
	...{ name, from, born: from - 30, kin: 1, gift: 0, death: 0, aim: 1, target: -1 },
	...{ sworn: 0, done: 0, by: -1, tax: 0, ...more }
});
const realm = (name: string, seat: number, rulers: object[], more: object = {}) => ({
	...{ name, seat, rulers, founded: 100, ended: 400, fate: 1, by: 1, why: 1, parent: -1 },
	...{ reason: 0, moves: [], ...more }
});
/** Two realms: in the first an oath against the second goes from Ana to her grandchild, who keeps it. */
const past = (first: object[]) => {
	const doc = {
		...{
			years: 500,
			step: 10,
			frame: 100,
			wars: [],
			faiths: [{ name: 'Mo', cell: 0 }],
			markets: [],
			weddings: [],
			disasters: [],
			decrees: []
		},
		realms: [realm('Ora', 0, first), realm('Tul', 1, [ruler('Ivo', 100)], { ended: 500, fate: 0 })]
	} as unknown as HistoryDocument;
	return {
		...{
			doc,
			dawn: 0,
			mesh: { sites: [0, 0, 9, 9], water: [0, 0] },
			alive: () => [9, 9, 9, 9, 9, 9]
		},
		held: (years: number[]) => new Int32Array(2 * (years.length + 1))
	} as unknown as History;
};
const oath = { aim: 7, target: 1, faith: 0 };

it('tells of an oath that three rulers swore, from the one who swore it to the one who kept it', () => {
	const history = past([
		ruler('Una', 170, { death: 2, by: 1 }),
		ruler('Ana', 200, oath),
		ruler('Bor', 230, { ...oath, sworn: 1 }),
		ruler('Cas', 260, { ...oath, sworn: 2, done: 280 })
	]);
	const [story] = stories(history, new Map([[0, 'Oraton']]));
	expect(story.hook).toMatch(
		/^Ana of Ora swore to win back .* It took three rulers and 80 years\.$/
	);
	expect(story.chapters.map((c) => c.year)).toEqual([200, 200, 230, 280]);
	expect(story.chapters[0].text).toMatch(
		/^Una rules Ora, .* and is murdered\. The neighbouring realm of Tul is behind it\.$/
	);
	expect(story.chapters[2].text).toBe(
		'Ana has ruled for 30 years, and dies without having kept the oath. Bor, their child, swears it again at the age of 30.'
	);
	expect(story.tale).toMatch(/^They say/);
	expect(byname(history.doc, 0, 3)).toBe('the Blessed');
});

it('tells of a throne taken by murder, and of nothing where nothing happened', () => {
	const knives = ['Ana', 'Bor', 'Cas'].map((name, k) =>
		ruler(name, 200 + 20 * k, { death: 2, by: 0, kin: 2 })
	);
	const towns = new Map([[0, 'Oraton']]);
	const [story, more] = stories(past([...knives, ruler('Dag', 260, { kin: 3 })]), towns);
	expect(story.hook).toBe(
		'In 40 years, three rulers of Ora were murdered by whoever took the throne after them.'
	);
	expect(story.chapters[1].text).toBe(
		'Bor became ruler by murder, and is not safe either. After 20 years Cas, their sibling, has Bor murdered in turn, and takes the throne.'
	);
	expect(more).toBeUndefined();
	expect(stories(past([ruler('Ana', 200)]), towns)).toEqual([]);
});

it('says why a war was begun, also for a ruler who had no faith when they came to rule', () => {
	const history = past([ruler('Ana', 200, { faith: -1 })]);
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
