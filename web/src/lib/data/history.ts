import type { CellMesh, HistoryDocument, RealmInfo, WarInfo } from './contract.ts';

/** The world in one year: arrays by cell. */
export interface Moment {
	year: number;
	/** Whose land it is and what its people believe, or -1. */
	realm: Int16Array;
	faith: Int16Array;
	people: Float32Array;
	/** The ages behind its people: 0 wanderers ... 5 the high age. */
	craft: Float32Array;
	/** Full-grown trees. */
	trees: Float32Array;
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
	/** The first year. */
	readonly first: Moment;
	private readonly frames: number;
	private readonly fields: Uint8Array[];
	private readonly realms: Ledger;
	private readonly faiths: Ledger;

	constructor(
		file: ArrayBuffer,
		readonly mesh: CellMesh
	) {
		const bytes = new Uint8Array(file);
		const length = new DataView(file).getUint32(0, true);
		this.doc = JSON.parse(
			new TextDecoder().decode(bytes.subarray(4, 4 + length))
		) as HistoryDocument;
		const cells = mesh.cellCount;
		this.frames = this.doc.years / this.doc.frame + 1;
		let at = 4 + length;
		const take = (n: number) => bytes.subarray(at, (at += n));
		this.fields = [0, 1, 2].map(() => {
			const field = take(cells * this.frames).slice();
			for (let i = 0; i < field.length; i++) if (i % this.frames) field[i] += field[i - 1];
			return field;
		});
		const numbers = (n: number) => {
			const [low, high] = [take(n), take(n)];
			return Uint16Array.from(low, (b, i) => b + 256 * high[i]);
		};
		const ledger = (): Ledger => {
			const from = new Uint32Array(cells + 1);
			numbers(cells).forEach((n, c) => (from[c + 1] = from[c] + n));
			const all = from[cells];
			return { from, year: numbers(all), to: Int16Array.from(numbers(all), (n) => n - 1) };
		};
		[this.realms, this.faiths] = [ledger(), ledger()];
		for (let frame = 0; frame < this.frames; frame++)
			for (let c = 0; c < cells; c++)
				while (this.fields[1][c * this.frames + frame] >= 25 * this.ages.length)
					this.ages.push(frame * this.doc.frame);
		this.first = this.at(0);
	}

	at(year: number): Moment {
		const cells = this.mesh.cellCount;
		const frame = Math.min(this.frames - 2, Math.floor(year / this.doc.frame));
		const part = year / this.doc.frame - frame;
		const field = (k: number, value: (byte: number) => number) =>
			Float32Array.from({ length: cells }, (_, c) => {
				const i = c * this.frames + frame;
				return value(this.fields[k][i] * (1 - part) + this.fields[k][i + 1] * part);
			});
		const owner = ({ from, year: when, to }: Ledger) =>
			Int16Array.from({ length: cells }, (_, c) => {
				let i = from[c + 1] - 1;
				while (i >= from[c] && when[i] * this.doc.step > year) i--;
				return i >= from[c] ? to[i] : -1;
			});
		return {
			year,
			realm: owner(this.realms),
			faith: owner(this.faiths),
			people: field(0, (b) => (b / 1.25) ** 2),
			craft: field(1, (b) => b / 25),
			trees: field(2, (b) => (b * 20) ** 2)
		};
	}

	/** The wars going on in `year`: all, or those of one realm. */
	wars(year: number, realm?: number): WarInfo[] {
		return this.doc.wars.filter(
			(w) =>
				w.from <= year &&
				w.to >= year &&
				(realm === undefined || w.attacker === realm || w.defender === realm)
		);
	}
}

/** Fetches a world's history; null if the engine fails to answer. */
export async function loadHistory(seed: number, mesh: CellMesh): Promise<History | null> {
	const response = await fetch(`/api/worlds/${seed}/history`).catch(() => null);
	return response?.ok ? new History(await response.arrayBuffer(), mesh) : null;
}

/** Who rules `realm` in `year`. */
export const rulerOf = (realm: RealmInfo, year: number) =>
	realm.rulers.findLast((r) => r.from <= year) ?? realm.rulers[0];

/** Why a war was begun, a region broke away or a ruler fell: by the contract's numbers. */
export const REASONS = [
	'',
	'land',
	'timber',
	'metal',
	'faith',
	'glory',
	'revenge',
	'hunger',
	'the distance to its seat',
	'its memory of conquest',
	'misrule'
];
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
	'the faith born there'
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
export const METALS = ['copper', 'iron', 'silver and gold'];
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

/** Wood a head uses a year, m³: firewood by how cold it is, and what is built and smelted by age (HistoryMaker.Land). */
export const woodUse = (celsius: number, craft: number): number =>
	1 +
	2 * Math.min(1, Math.max(0, (12 - celsius) / 14)) +
	[0.02, 0.1, 0.3, 0.45, 0.6, 0.7][Math.min(5, Math.floor(craft))];

/** The most telling thing going on in `year`, in a sentence, or ''. */
export function news({ doc, ages }: History, year: number): string {
	const name = (realm: number) => doc.realms[realm].name;
	const recent = (when: number, years: number) => when <= year && when > year - years;
	const age = ages.findLastIndex((from) => recent(from, 60));
	if (age > 0) return `The first ${AGES[age].people.toLowerCase()} appear`;
	const found: [number, string][] = [
		...doc.disasters
			.filter((d) => recent(d.year, 20))
			.map((d): [number, string] => [
				d.dead,
				`${d.volcano < 0 ? 'Plague' : 'A volcano erupts'}: ${count(d.dead)} dead`
			]),
		...doc.wars
			.filter((w) => w.from <= year && w.to >= year)
			.map((w): [number, string] => [
				3 * w.dead,
				`${rulerOf(doc.realms[w.attacker], w.from).name} of ${name(w.attacker)} attacks ${name(w.defender)} for ${REASONS[w.reason]}`
			]),
		...doc.realms.flatMap((r): [number, string][] => [
			...(r.parent >= 0 && recent(r.founded, 30)
				? [
						[3000, `${r.name} breaks away from ${name(r.parent)} over ${REASONS[r.reason]}`] as [
							number,
							string
						]
					]
				: []),
			...(r.fate === 2 && recent(r.ended, 30)
				? [
						[200 * r.rulers.length, `${r.name} falls apart over ${REASONS[r.why]}`] as [
							number,
							string
						]
					]
				: []),
			...(r.fate === 1 && recent(r.ended, 20)
				? [[200 * r.rulers.length, `${name(r.by)} conquers ${r.name}`] as [number, string]]
				: [])
		]),
		...doc.faiths
			.filter((f) => recent(f.founded, 60))
			.map((f): [number, string] => [
				2500,
				`The faith of ${f.name}, of ${REVERES[f.reveres]}, begins`
			])
	];
	return found.reduce((best, one) => (one[0] > best[0] ? one : best), [0, ''])[1];
}

/** A number as people say it: 3 figures at most. */
export function count(n: number): string {
	if (n >= 1e9) return `${+(n / 1e9).toPrecision(3)} billion`;
	if (n >= 1e6) return `${+(n / 1e6).toPrecision(3)} million`;
	return (+n.toPrecision(n >= 1000 ? 3 : 2)).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

/** Where `year` lies on the slider, from 0 to 1. The ages have equal shares of it, for they grow shorter as more happens. */
export function placeOf({ ages, doc }: Pick<History, 'ages' | 'doc'>, year: number): number {
	const age = ages.findLastIndex((from) => from <= year);
	const next = ages[age + 1] ?? doc.years;
	return (age + (year - ages[age]) / Math.max(1, next - ages[age])) / ages.length;
}

/** The year at a place on the slider, to the step history moves by. */
export function yearAt({ ages, doc }: Pick<History, 'ages' | 'doc'>, place: number): number {
	const age = Math.min(ages.length - 1, Math.floor(place * ages.length));
	const next = ages[age + 1] ?? doc.years;
	const year = ages[age] + (place * ages.length - age) * (next - ages[age]);
	return Math.min(doc.years, Math.round(year / doc.step) * doc.step);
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
