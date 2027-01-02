import {
	ENGINE_VERSION,
	type CellMesh,
	type FaithInfo,
	type HistoryDocument,
	type RealmInfo,
	type WarInfo
} from './contract.ts';
import { unpack } from './packed.ts';
import { REALMS } from '#lib/render/palette.ts';

/** The world in one year: arrays by cell. */
export interface Moment {
	year: number;
	/** Whose land it is, what its people believe and which people they are, or -1. */
	realm: Int16Array;
	faith: Int16Array;
	folk: Int16Array;
	people: Float32Array;
	/** The ages behind its people: 0 wanderers ... 5 the high age. */
	craft: Float32Array;
	/** Full-grown trees. */
	trees: Float32Array;
	/** The share of its people who are not free. */
	bound: Float32Array;
	/** How far each delta reaches, as a share of what it does at the end. */
	deltas: number[];
}

/** What people are called by how far they have come, and the age that begins when the first of them get there. */
export const AGES = [
	{ people: 'Wanderers', age: 'Age of campfires' },
	{ people: 'Farmers', age: 'Age of farmers' },
	{ people: 'Villagers', age: 'Age of villages' },
	{ people: 'Hill-fort builders', age: 'Age of strongholds' },
	{ people: 'Townsfolk', age: 'Age of kingdoms' },
	{ people: 'Castle builders', age: 'High age' }
];

/** A colour for each realm: the one least used so far near its seat and in its time. */
export function hues(
	realms: Pick<RealmInfo, 'seat' | 'founded' | 'ended'>[],
	sites: number[]
): number[] {
	const out: number[] = [];
	for (const { seat, founded, ended } of realms) {
		const used = new Float64Array(REALMS.length);
		out.forEach((hue, i) => {
			const other = realms[i];
			const years = Math.min(ended, other.ended) - Math.max(founded, other.founded);
			if (years <= 0) return;
			const dx = sites[2 * seat] - sites[2 * other.seat];
			const dy = sites[2 * seat + 1] - sites[2 * other.seat + 1];
			used[hue] += years / (dx * dx + dy * dy + 100);
		});
		// Of those equally free, the next in turn.
		const turn = Array.from(used, (_, k) => (k + out.length) % REALMS.length);
		out.push(turn.reduce((best, k) => (used[k] < used[best] ? k : best)));
	}
	return out;
}

/** Changes of owner, cell by cell: those of cell c are from[c] to from[c + 1]. */
interface Ledger {
	from: Uint32Array;
	year: Uint16Array;
	to: Int16Array;
}

/** A world's history (HistoryExporter), held whole, so any year of it can be shown at once. */
export class History {
	readonly doc: HistoryDocument;
	/** The first year of each of AGES, for as many as anyone reached. */
	readonly ages: number[] = [];
	/** The year before the first realm: years are counted from here, and before it back from here. */
	readonly dawn: number;
	/** The first year. */
	readonly first: Moment;
	/** The most people who ever lived in each cell. */
	readonly most: Float32Array;
	/** Which towns have walls, and since when (walls). */
	readonly walls: Map<number, number>;
	/** Which of REALMS' colours each realm is drawn in. */
	readonly hues: number[];
	/** The year the first of them wrote. */
	private readonly writing: number;
	private readonly frames: number;
	private readonly fields: Uint8Array[];
	private readonly realms: Ledger;
	private readonly faiths: Ledger;
	private readonly folks: Ledger;

	constructor(
		file: ArrayBuffer,
		readonly mesh: CellMesh
	) {
		const [doc, bytes] = unpack(file);
		this.doc = doc as HistoryDocument;
		this.writing = this.doc.discoveries.find((d) => d.what === 7)?.year ?? Infinity;
		const cells = mesh.cellCount;
		this.frames = this.doc.years / this.doc.frame + 1;
		let at = 0;
		const take = (n: number) => bytes.subarray(at, (at += n));
		this.fields = [0, 1, 2, 3].map(() => {
			const field = take(cells * this.frames).slice();
			for (let row = 0; row < field.length; row += this.frames)
				for (let i = row + 1; i < row + this.frames; i++) field[i] += field[i - 1];
			return field;
		});
		const numbers = (n: number) => {
			const [low, high] = [take(n), take(n)];
			return new Uint16Array(n).map((_, i) => low[i] + 256 * high[i]);
		};
		const ledger = (): Ledger => {
			const from = new Uint32Array(cells + 1);
			numbers(cells).forEach((n, c) => (from[c + 1] = from[c] + n));
			const all = from[cells];
			return { from, year: numbers(all), to: new Int16Array(numbers(all)).map((n) => n - 1) };
		};
		[this.realms, this.faiths, this.folks] = [ledger(), ledger(), ledger()];
		for (let frame = 0; frame < this.frames; frame++)
			for (let c = 0; c < cells; c++)
				while (this.fields[1][c * this.frames + frame] >= 25 * this.ages.length)
					this.ages.push(frame * this.doc.frame);
		const { realms, step } = this.doc;
		this.dawn = realms.length
			? Math.floor((Math.min(...realms.map((r) => r.founded)) - 1) / step) * step
			: 0;
		this.first = this.at(0);
		this.most = new Float32Array(cells).map((_, c) => {
			let most = 0;
			for (let frame = 0; frame < this.frames; frame++)
				most = Math.max(most, this.fields[0][c * this.frames + frame]);
			return (most / 0.8) ** 2;
		});
		this.hues = hues(this.doc.realms, mesh.sites);
		this.walls = walls(this.doc);
	}

	at(year: number): Moment {
		const cells = this.mesh.cellCount;
		const frame = Math.min(this.frames - 2, Math.floor(year / this.doc.frame));
		const part = year / this.doc.frame - frame;
		// This runs ten times a second while history plays: plain loops, several times as fast as Float32Array.from.
		const field = (k: number, value: (byte: number) => number) => {
			const [bytes, out] = [this.fields[k], new Float32Array(cells)];
			for (let c = 0, i = frame; c < cells; c++, i += this.frames)
				out[c] = value(bytes[i] * (1 - part) + bytes[i + 1] * part);
			return out;
		};
		const owner = (ledger: Ledger) => {
			const out = new Int16Array(cells);
			for (let c = 0; c < cells; c++) out[c] = this.holder(ledger, c, year);
			return out;
		};
		return {
			year,
			realm: owner(this.realms),
			faith: owner(this.faiths),
			folk: owner(this.folks),
			people: field(0, (b) => (b / 0.8) ** 2),
			craft: field(1, (b) => b / 25),
			trees: field(2, (b) => (b * 20) ** 2),
			bound: field(3, (b) => b / 100),
			deltas: this.doc.deltas[frame].map(
				(reach, k) => reach + (this.doc.deltas[frame + 1][k] - reach) * part
			)
		};
	}

	private holder({ from, year: when, to }: Ledger, cell: number, year: number): number {
		let i = from[cell + 1] - 1;
		while (i >= from[cell] && when[i] * this.doc.step > year) i--;
		return i >= from[cell] ? to[i] : -1;
	}

	/** Cells held by each realm in each of `years`, which ascend: realm by realm. */
	held(years: number[]): Int32Array {
		const { from, year, to } = this.realms;
		const row = years.length + 1;
		const out = new Int32Array(this.doc.realms.length * row);
		const at = (when: number) => {
			const i = years.findIndex((y) => y >= when);
			return i < 0 ? years.length : i;
		};
		const place = Uint16Array.from({ length: this.doc.years / this.doc.step + 1 }, (_, k) =>
			at(k * this.doc.step)
		);
		for (let cell = 0; cell < this.mesh.cellCount; cell++)
			for (let i = from[cell]; i < from[cell + 1]; i++) {
				if (to[i] < 0) continue;
				out[to[i] * row + place[year[i]]]++;
				if (i + 1 < from[cell + 1]) out[to[i] * row + place[year[i + 1]]]--;
			}
		for (let i = 0; i < out.length; i++) if (i % row) out[i] += out[i - 1];
		return out;
	}

	/** How many people live in the world at the start of each frame. */
	alive(): number[] {
		const out = new Array<number>(this.frames).fill(0);
		const [people] = this.fields;
		for (let row = 0; row < people.length; row += this.frames)
			for (let i = 0; i < this.frames; i++) out[i] += (people[row + i] / 0.8) ** 2;
		return out;
	}

	/** Who ruled `cell` from when, in order; -1 for no one. */
	masters(cell: number): { year: number; realm: number }[] {
		const { from, year, to } = this.realms;
		return Array.from({ length: from[cell + 1] - from[cell] }, (_, i) => ({
			year: year[from[cell] + i] * this.doc.step,
			realm: to[from[cell] + i]
		}));
	}

	/** Whose `cell` was before what happened there in `year`, and after it. */
	owners(cell: number, year: number): [before: number, after: number] {
		const now = year - (year % this.doc.step);
		return [this.holder(this.realms, cell, now - 1), this.holder(this.realms, cell, now)];
	}

	/** Who won the deadliest battle of a war, and who lost it, of the two who fought the war: those who hold the field after it. */
	victor({ attacker, defender, with: friends, battle }: WarInfo): [won: number, lost: number] {
		const [before, after] = this.owners(battle[1], battle[0]);
		const ours = before === attacker || friends.includes(before);
		return ours === (before === after) ? [attacker, defender] : [defender, attacker];
	}

	/** Who stormed a city that year, from whom, and since when they were at war; null if it began no earlier. */
	siege({ cell, year }: { cell: number; year: number }) {
		const [lost, won] = this.owners(cell, year);
		const war = this.wars(year - 1, won).find((w) =>
			[w.attacker, w.defender, ...w.with, ...w.against].includes(lost)
		);
		return war && won !== lost ? { won, lost, from: war.from } : null;
	}

	/** Whether people lived in `cell` all the time between two years. */
	lived(cell: number, from: number, to: number): boolean {
		const frames = [from, to].map((year) => cell * this.frames + Math.floor(year / this.doc.frame));
		return !this.fields[0].subarray(frames[0], frames[1] + 1).includes(0);
	}

	/** How far the people of `cell` had come at the end of `year`'s frame. */
	craftAt(cell: number, year: number): number {
		const frame = Math.min(this.frames - 1, Math.ceil(year / this.doc.frame));
		return this.fields[1][cell * this.frames + frame] / 25;
	}

	/** Whether anyone in `cell` could write in `year`: what happened before is known from songs and ruins. */
	writes(cell: number, year: number): boolean {
		return year >= this.writing && this.craftAt(cell, year) >= 2.4;
	}

	/** How many a year walk to where a faith began. */
	pilgrims({ pilgrims }: FaithInfo, year: number): number {
		return pilgrims[Math.min(pilgrims.length - 1, Math.floor(year / this.doc.frame))];
	}

	/** The wars going on in `year`: all, or those of one realm. */
	wars(year: number, realm?: number): WarInfo[] {
		return this.doc.wars.filter(
			(w) =>
				w.from <= year &&
				w.to >= year &&
				(realm === undefined || [w.attacker, w.defender, ...w.with, ...w.against].includes(realm))
		);
	}
}

/** Fetches a world's history; null if the engine fails to answer. */
export async function loadHistory(seed: number, mesh: CellMesh): Promise<History | null> {
	const response = await fetch(`/api/worlds/${seed}/history?v=${ENGINE_VERSION}`).catch(() => null);
	return response?.ok ? new History(await response.arrayBuffer(), mesh) : null;
}

/** Who rules `realm` in `year`. */
export const rulerOf = (realm: RealmInfo, year: number) =>
	realm.rulers.findLast((r) => r.from <= year) ?? realm.rulers[0];

/** Whether a town stands in `cell` at a moment: enough people, and past the age of farmsteads. */
export const inTown = ({ craft, people }: Moment, cell: number) =>
	craft[cell] >= VILLAGERS && people[cell] >= 300;
/** People at `VILLAGERS` ages or beyond live in houses, not round campfires. */
export const VILLAGERS = 2;

/** The cell a realm was ruled from in a year. */
export const seatOf = ({ moves, seat }: Pick<RealmInfo, 'moves' | 'seat'>, year: number) =>
	moves.findLast((m) => m.year <= year)?.cell ?? seat;

/** Every cell that was ever ruled from or traded in, and the year its town had walls: once war had come to the realm ruled from there, the town had been stormed, or a ruler was known for them; Infinity if never. */
export function walls(doc: HistoryDocument): Map<number, number> {
	const out = new Map<number, number>();
	const wall = (cell: number, year = Infinity) =>
		out.set(cell, Math.min(year, out.get(cell) ?? Infinity));
	doc.realms.forEach((realm) =>
		[realm, ...realm.moves].forEach((at) => wall('seat' in at ? at.seat : at.cell))
	);
	doc.markets.forEach(({ cell }) => wall(cell));
	for (const { attacker, defender, with: friends, against, from } of doc.wars)
		for (const realm of [attacker, defender, ...friends, ...against])
			wall(seatOf(doc.realms[realm], from), from + BUILT);
	for (const { what, cell, year } of doc.monuments) if (what === 3) wall(cell, year);
	for (const { blow, cell, year } of doc.disasters) if (blow === 5) wall(cell, year + BUILT);
	return out;
}
/** Years a town takes to wall itself. */
const BUILT = 10;

export const RENOWN = [
	'its grain',
	'its herds and horses',
	'its ships and fishers',
	'its timber and carpenters',
	'its bronze',
	'its iron and smiths',
	'its silver and gold',
	'its conquests',
	'its learning',
	'the faith born there',
	'its markets and merchants'
];
/** From this craft on towns hold a yearly fair. */
export const FAIRS = 2.8;
/** What is traded. */
export const GOODS = [
	'obsidian',
	'grain',
	'timber',
	'salt',
	'copper',
	'iron',
	'silver and gold',
	'furs',
	'spices and dyes',
	'wine',
	'coal',
	'amber',
	'gems'
];
export const GIFTS = ['a warrior', 'a wise ruler', 'a pious ruler', 'a weak ruler'];
export const REVERES = [
	'the sea',
	'the river',
	'the mountain',
	'the fire below',
	'the forest',
	'the sun',
	'the sky',
	'the ancestors'
];
export const METALS = ['copper', 'iron', 'silver and gold', 'coal, as wood is dear', 'gems'];
export const HERDS: Record<number, string> = {
	2: 'reindeer',
	3: 'goats',
	4: 'pigs and cattle',
	5: 'pigs and cattle',
	6: 'pigs and cattle',
	7: 'horses, cattle and sheep',
	8: 'goats and camels',
	9: 'cattle and goats',
	10: 'cattle and pigs',
	11: 'pigs and fowl',
	12: 'geese and cattle'
};

/** What rulers build. */
export const WORKS = [
	'a ring of standing stones',
	'a mound over a grave',
	'a great temple',
	'walls round its seat',
	'canals for the fields',
	'a paved road',
	'a harbour with a light',
	'a library',
	'a fort where trouble comes through'
];

/** What a temple or a fort is once it has been made greater once, twice and three times. */
export const GREATER: Record<number, readonly string[]> = {
	2: [
		'a temple of stone',
		'a high house of its faith',
		'one of the greatest houses of faith ever built'
	],
	8: ['a castle of stone', 'a castle with two wards', 'a great castle with three wards']
};

/** What the fields grow, where a year is `celsius` warm on average and brings `rain` mm. */
export const crops = (celsius: number, rain: number): string =>
	celsius < 5
		? 'barley and rye'
		: celsius < 10
			? 'rye, oats and cabbage'
			: celsius < 15
				? 'wheat, barley and beans'
				: celsius < 21
					? rain < 700
						? 'wheat, olives and vines'
						: 'wheat, millet and fruit'
					: rain < 700
						? 'millet and dates'
						: rain < 1000
							? 'millet, sorghum and beans'
							: 'rice and yams';

/** Hands out of a hundred not in the fields, once a people has villages: more as each farmer feeds more. */
const SPARED = [0, 2, 8, 14, 20, 25];

/** Of a hundred people who live by `craft` where a head burns and builds with `wood` m³ a year: what they do, most first. */
export function trades(craft: number, herding: boolean, wood: number): [string, number][] {
	if (craft < 1)
		return [
			['gather', 60],
			['hunt and fish', 40]
		];
	const age = Math.min(5, Math.floor(craft));
	const spared = SPARED[age] + (SPARED[Math.min(5, age + 1)] - SPARED[age]) * (craft - age);
	// A woodcutter fells, splits and hauls some 100 m³ a year with an axe and an ox.
	const cutters = wood;
	const fields = 100 - spared - cutters;
	const list: [string, number][] = [
		['farm', fields * (herding ? 0.45 : 0.85)],
		['herd', fields * (herding ? 0.55 : 0.15)],
		['cut wood', cutters],
		['build, weave and smith', spared * 0.55],
		['trade and carry', spared * 0.2],
		['bear arms', spared * 0.15],
		['pray and rule', spared * 0.1]
	];
	return list
		.map(([what, n]): [string, number] => [what, Math.round(n)])
		.filter(([, n]) => n > 0)
		.sort((a, b) => b[1] - a[1]);
}

/**
 * Who lives how long, by craft and whether they live in a market town: of a hundred born how many live to 15 and to 60, and of a
 * hundred alive how many are children and how many over 60. Numbers hold steady: as many are born as die. The rulers' children
 * in the history follow the same table (HistoryMaker.Houses).
 */
export function ages(craft: number, town: boolean) {
	const grown = craft < 1 ? 0.57 : town ? 0.45 : 0.51;
	const infants = craft < 1 ? 0.23 : town ? 0.3 : 0.27;
	const alive = [1];
	for (let age = 1; age < 85; age++) {
		// Age itself takes them at 45 to 84, mostly about 64; before that fevers, falls and births take 12 in 1,000 a year.
		const worn = Math.min(1, Math.max(0, (age - 45) / 39));
		const strong = worn < 0.5 ? 1 - 2 * worn * worn : 2 * (1 - worn) ** 2;
		alive.push(
			age <= 15
				? 1 - infants - ((age - 1) / 14) * (1 - infants - grown)
				: grown * 0.988 ** (age - 15) * strong
		);
	}
	const living = (from: number, to: number) =>
		alive.slice(from, to).reduce((sum, share) => sum + share, 0);
	const percent = (share: number) => Math.round(100 * share);
	return {
		grown: percent(grown),
		old: percent(alive[60]),
		children: percent(living(0, 15) / living(0, 85)),
		elders: percent(living(60, 85) / living(0, 85))
	};
}

/** Wood a head uses a year, m³: firewood by how cold it is, and what is built and smelted by age (HistoryMaker.Land). */
export const woodUse = (celsius: number, craft: number): number =>
	1 +
	2 * Math.min(1, Math.max(0, (12 - celsius) / 14)) +
	[0.02, 0.1, 0.3, 0.45, 0.6, 0.7][Math.min(5, Math.floor(craft))];

/** A number as people say it: 3 figures at most. */
export function count(n: number): string {
	if (n >= 1e9) return `${+(n / 1e9).toPrecision(3)} billion`;
	if (n >= 1e6) return `${+(n / 1e6).toPrecision(3)} million`;
	return WHOLE.format(+n.toPrecision(n >= 1000 ? 3 : 2));
}
/** Kept, as making one takes far longer than using it. */
const WHOLE = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** A year as people write it. */
export const dated = ({ dawn }: Pick<History, 'dawn'>, year: number): string =>
	year > dawn ? `${year - dawn}` : `${dawn - year} before the realms`;
/** The same standing alone, as in a title. */
export const inYear = ({ dawn }: Pick<History, 'dawn'>, year: number): string =>
	year > dawn ? `Year ${year - dawn}` : `${dawn - year} years before the realms`;

/** How much of the slider the years before the first realm have: they are over half of all, and little happens in them. */
const PROLOGUE = 0.15;

/** Where `year` lies on the slider, from 0 to 1. */
export function placeOf({ dawn, doc }: Pick<History, 'dawn' | 'doc'>, year: number): number {
	return year < dawn
		? (PROLOGUE * year) / dawn
		: PROLOGUE + ((1 - PROLOGUE) * (year - dawn)) / (doc.years - dawn);
}

/** The year at a place on the slider, to the step history moves by. */
export function yearAt({ dawn, doc }: Pick<History, 'dawn' | 'doc'>, place: number): number {
	const year =
		place < PROLOGUE
			? (place / PROLOGUE) * dawn
			: dawn + ((place - PROLOGUE) / (1 - PROLOGUE)) * (doc.years - dawn);
	return Math.round(year / doc.step) * doc.step;
}

/** What homes are by age, and the trees one takes. */
export const HOMES: [string, number][] = [
	['Caves, and shelters of branches and hide', 0],
	['Huts of poles and thatch', 8],
	['Longhouses', 40],
	['Timber halls behind a palisade', 50],
	['Timber-framed houses', 72],
	['Timber-framed houses round a castle', 72]
];
