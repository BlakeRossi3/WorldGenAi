import type { WarInfo, WorldDocument } from './contract.ts';
import {
	count,
	crops,
	dated,
	GOODS,
	GREATER,
	REVERES,
	seatOf,
	type History,
	type Moment
} from './history.ts';
import { NEAR } from './chronicle.ts';
import { BECAUSE, cause, number, reigning, tolled } from './names.ts';

/** A moment of a story, and where to look. */
export interface Chapter {
	title: string;
	text: string;
	year: number;
	cell: number;
	/** What there is to see up close, as loadSpot takes it. */
	spot?: string;
	/** Whether it is seen from so high that borders show. */
	wide?: boolean;
	/** The light it is told in; day if none. */
	mood?: 'dusk' | 'night' | 'winter';
}

/** A chapter. What has nothing to say in `text` leaves a gap, which is closed. */
export const scene = (
	title: string,
	year: number,
	cell: number,
	text: string,
	look: Pick<Chapter, 'spot' | 'wide' | 'mood'> = {}
): Chapter => ({ ...{ title, year, cell, text: text.replace(/ +/g, ' ').trim() }, ...look });

export const upper = (text: string) => text[0].toUpperCase() + text.slice(1);
export const years = (n: number) =>
	n ? `${n > 999 ? count(n) : number(n)} year${n === 1 ? '' : 's'}` : 'less than a year';
/** Whose: "Ana’s", "Yathus’". */
export const s = (name: string) => `${name}’${name.endsWith('s') ? '' : 's'}`;
/** Names in a row: "A, B and C", of four and more the first two. */
export const row = (names: string[]) =>
	names.length > 3
		? `${names[0]}, ${names[1]} and ${number(names.length - 2)} others`
		: names.join(', ').replace(/, ([^,]*)$/, ' and $1');

const NTH = 'first,second,third,fourth,fifth,sixth,seventh,eighth,ninth,tenth'.split(',');
/** The place in a row of the one numbered `k` from 0. */
export const nth = (k: number) =>
	NTH[k] ??
	`${k + 1}${['th', 'st', 'nd', 'rd'][k % 100 > 9 && k % 100 < 13 ? 0 : (k + 1) % 10] ?? 'th'}`;

/**
 * One of `ways` to say something, the same each time it is told: `key` is what it is about. Of things that come again within a story,
 * the one numbered `turn` is said in another way than those before it.
 */
export function say(key: string, ways: string[], turn = 0): string {
	let hash = 2166136261;
	for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
	return ways[(((hash ^ (hash >>> 15)) >>> 0) + turn) % ways.length];
}

/** How a ruler's time ended, by the contract's numbers. */
export const FATES = [
	'dies',
	'falls in battle',
	'is murdered',
	'is overthrown',
	'loses throne and realm together'
];

/** What a country looks like, by the contract's biomes. */
const COUNTRY = [
	'by the water',
	'at the edge of the ice',
	'on cold plains without a tree',
	'high in the mountains',
	'among dark pine woods',
	'in a country of oak and beech',
	'among woods that drip with rain',
	'on open grassland',
	'at the edge of the desert',
	'on dry grassland',
	'among palms and thick woods',
	'in the jungle',
	'among marshes'
];
/** Letters a chapter may have: what fits a phone's screen. */
const LONGEST = 320;
const DUG = ['copper', 'iron', 'silver', 'coal', 'gem'];

/** What of a world stories name. */
export type Land = Pick<WorldDocument, 'map' | 'rivers' | 'ranges' | 'volcanoes'>;
export type Teller = ReturnType<typeof teller>;

/** Words for the people, places and wars of a world, all of them from its records. `towns`: their names, by cell. */
export function teller(
	{ map, rivers, ranges, volcanoes }: Land,
	history: History,
	towns: Map<number, string>
) {
	const { doc, mesh } = history;
	const { realms, wars } = doc;
	const name = (realm: number) => realms[realm].name;
	const ruler = (realm: number, year: number) =>
		realms[realm].rulers[reigning(doc, realm, year)].name;
	/** A ruler and their realm. */
	const who = (realm: number, year: number) => `${ruler(realm, year)} of ${name(realm)}`;
	const seat = (realm: number, year: number) => seatOf(realms[realm], year);
	const [east, south] = [0, 1].map((k) => (cell: number) => mesh.sites[2 * cell + k]);
	const far = (a: number, b: number) => Math.hypot(east(a) - east(b), south(a) - south(b));
	/** Kilometres between two cells, roundly. */
	const apart = (a: number, b: number) =>
		count(10 * Math.max(1, Math.round((far(a, b) * map.kilometresPerUnit) / 10)));

	/** Which part of the land a cell lies in. */
	const where = (cell: number) => {
		const [x, y] = [east(cell) / map.width, south(cell) / map.height];
		const part = `${y < 0.36 ? 'north' : y > 0.64 ? 'south' : ''}${x < 0.36 ? 'west' : x > 0.64 ? 'east' : ''}`;
		return part ? `the ${part.replace(/(north|south)(.)/, '$1-$2')}` : 'the middle of the land';
	};
	const closest = new Map<number, number>();
	const nearest = (cell: number) => {
		let best = closest.get(cell);
		if (best === undefined) {
			let least = Infinity;
			for (const c of towns.keys()) if (far(c, cell) < least) [best, least] = [c, far(c, cell)];
			closest.set(cell, best!);
		}
		return best!;
	};
	/** The town at a cell, or where that cell is. */
	const town = (cell: number) => {
		const near = nearest(cell);
		if (near === cell) return towns.get(cell)!;
		return far(near, cell) < NEAR ? `a town near ${towns.get(near)}` : `a town in ${where(cell)}`;
	};
	/** The town at a cell, or the one it lies near. */
	const by = (cell: number) => town(cell).replace('a town near ', '');

	/** What the country at a cell is like, or was before anyone ploughed it: "on the coast", "on the Hatu", "below the Khar Mountains". */
	const lie = (cell: number, wild = false) => {
		const close = (x: number, y: number) => Math.hypot(x - east(cell), y - south(cell));
		const coast = mesh.water.some((w, c) => w === 1 && far(c, cell) < 1.4 * map.spacing);
		for (const { name, points } of rivers) {
			if (!name) continue;
			if (coast && close(points.at(-3)!, points.at(-2)!) < map.spacing)
				return `at the mouth of the ${name}`;
			for (let i = 0; i < points.length; i += 3)
				if (close(points[i], points[i + 1]) < 0.7 * map.spacing) return `on the river ${name}`;
		}
		const fire = volcanoes.find((v) => far(v.cell, cell) < 3 * map.spacing);
		if (fire) return `in sight of the volcano ${fire.name}`;
		if (coast) return say(`${cell}`, ['on the coast', 'by the sea']);
		if (mesh.water.some((w, c) => w === 2 && far(c, cell) < 1.4 * map.spacing)) return 'by a lake';
		const range = ranges.find(({ cells }) => cells.some((c) => far(c, cell) < 2 * map.spacing));
		if (range) return `below ${range.name.endsWith('Mountains') ? 'the ' : ''}${range.name}`;
		return mesh.landform[cell] === 2
			? 'in hill country'
			: mesh.landform[cell] === 4
				? 'on a high plain'
				: wild || mesh.temperature[cell] <= 0
					? COUNTRY[mesh.biome[cell]]
					: say(`${cell}`, [
							COUNTRY[mesh.biome[cell]],
							`in a country of ${crops(mesh.temperature[cell], mesh.rainfall[cell])}`
						]);
	};

	const told = new Map<string, number>();
	/** One of `ways`, another each time this world's stories need one for the same thing. */
	const vary = (thing: string, ways: string[]) => {
		const turn = told.get(thing) ?? 0;
		told.set(thing, turn + 1);
		return say(`${thing}${realms[0].name}`, ways, turn);
	};

	const moments = new Map<number, Moment>();
	/** The world in a year. */
	const at = (year: number) => {
		if (!moments.has(year)) moments.set(year, history.at(year));
		return moments.get(year)!;
	};

	/** Who the ruler numbered `k` in its line was to the one before, whom the sentence has named. */
	const kin = (realm: number, k: number) =>
		[
			'who is not of their family',
			'their child',
			'their sibling',
			'their cousin',
			'who was chosen to follow them'
		][realms[realm].rulers[k].kin];
	/** The same where it has not. */
	const heir = (realm: number, k: number) => {
		const { rulers } = realms[realm];
		const { kin, name } = rulers[k];
		if (!k) return `${name}, who founded it,`;
		const how = ['the first of another house after', 'child of', 'sibling of', 'cousin of'][kin];
		return `${name}, ${how ?? 'chosen to follow'} ${rulers[k - 1].name},`;
	};
	const until = (realm: number, k: number) =>
		realms[realm].rulers[k + 1]?.from ?? realms[realm].ended;
	/** How old a ruler was when they came to rule, and what they were like: "a warrior of 19". */
	const aged = (realm: number, k: number) => {
		const { from, born, gift } = realms[realm].rulers[k];
		const age = from - born;
		if (age < 2) return 'still in the cradle';
		if (age < 15) return `only ${number(age)} years old`;
		return [
			`a warrior of ${age}`,
			`${age} years old and wise`,
			`${age} years old and devout`,
			`${age} years old`
		][gift];
	};

	/** What hangs over the land in a year, in a sentence; '' if nothing does. */
	const omen = (year: number, realm: number) => {
		const lately = (blow: number, past: number) =>
			doc.disasters.findLast((d) => d.blow === blow && d.year <= year && d.year > year - past);
		const ash = lately(7, 12);
		if (ash) return 'Ash from a volcano has dimmed the sun, and the summers are cold.';
		const hunger = lately(2, 10);
		if (hunger && history.owners(hunger.cell, hunger.year)[0] === realm)
			return `The harvest has failed not long ago, and ${count(hunger.dead)} people there have starved.`;
		const plague = lately(0, 15);
		return plague && plague.dead > 20_000
			? `Plague has been in the land, and ${count(plague.dead)} people are dead of it.`
			: '';
	};

	/** Why a war was begun, with the place or the people it was about: what follows "attacks X". */
	const why = (w: WarInfo, key: string, turn: number) => {
		const held = (cell: number) => history.owners(cell, w.from)[0] === w.defender;
		const { rulers, folk } = realms[w.attacker];
		const began = rulers[reigning(doc, w.attacker, w.from)];
		const home = by(seat(w.attacker, w.from));
		const [land, wood] = [`${key}land`, `${key}wood`];
		if (w.reason === 1)
			return say(
				land,
				[
					'to take its land',
					`for its fields, because the country round ${home} is full`,
					'because it has land, and they need more'
				],
				turn
			);
		if (w.reason === 2)
			return say(
				wood,
				[
					'to take its woods',
					`for its timber, because the woods round ${home} are felled`,
					'because it has trees, and they have hardly any left'
				],
				turn
			);
		if (w.reason === 3) {
			const mine = doc.mines.find((m) => m.opened <= w.from && m.closed >= w.from && held(m.cell));
			if (mine) return `to take its ${DUG[mine.metal]} mines near ${by(mine.cell)}`;
		}
		if (w.reason === 14) {
			const [place, good] = [town(w.over[0]), GOODS[w.over[1]]];
			return say(
				`${key}toll`,
				[
					`to take ${place}, which takes toll on the ${good} they buy`,
					`over ${place}, because their ${good} comes through it and pays toll there`,
					`for the tolls of ${place}, where ${good} comes through on its way to them`
				],
				turn
			);
		}
		if (w.reason === 7) {
			const famine = doc.disasters.findLast(
				(d) => d.blow === 2 && d.year <= w.from && history.owners(d.cell, d.year)[0] === w.attacker
			);
			if (famine)
				return `to take its grain, because their own harvest has failed and ${count(famine.dead)} people have starved`;
		}
		if (w.reason === 11) {
			const wed = doc.weddings.findLast(
				(m) => m.year <= w.from && m.year > w.from - 80 && joins(m, w.attacker, w.defender)
			);
			return wed
				? 'to claim its throne, as their houses are joined by marriage'
				: 'to take its throne, over which the heirs are quarrelling';
		}
		if (w.reason === 18)
			return `to bring all who speak ${doc.folks[folk]?.name ?? 'their language'} under one ruler`;
		if (w.reason === 5 && w.from - began.born < 30)
			return `to win a name at the age of ${number(w.from - began.born)}`;
		return cause(history, w);
	};

	/** What a war led to, as a clause. */
	const result = (w: WarInfo) => {
		const [a, d] = [realms[w.attacker], realms[w.defender]];
		const gone = (r: typeof a) => r.fate === 1 && r.ended >= w.from && r.ended <= w.to + 10;
		// As wide as the cells that changed hands, at 25 km a day.
		const days = Math.round(Math.sqrt(Math.abs(w.won) * 228) / 25);
		const taken = [
			'a few border villages',
			'a country a day’s walk across',
			`a country ${number(days)} days’ walk across`
		][Math.min(2, days)];
		if (gone(d) && d.by === w.attacker) return `${a.name} has swallowed ${d.name} whole`;
		if (gone(a) && [w.defender, ...w.against].includes(a.by))
			return `it is ${a.name} that is conquered, by ${name(a.by)}`;
		if (w.reason === 14 && w.won > 0 && tolled(history, w) === w.attacker)
			return `${a.name} has ${town(w.over[0])} and its tolls`;
		if (!w.won)
			return say(`${a.name}${w.from}`, [
				'the border is where it was before',
				'neither side has won a field',
				'no one can say what it was good for'
			]);
		return w.won > 0
			? `${a.name} has taken ${taken}`
			: `${a.name} has lost ${taken} that it owned before`;
	};

	/** The ruler of one of the two sides whom the war killed, and their realm; null if none was. */
	const slain = (w: WarInfo) => {
		for (const [realm, foe] of [
			[w.attacker, w.defender],
			[w.defender, w.attacker]
		]) {
			const { rulers } = realms[realm];
			const k = rulers.findIndex(
				(r, i) =>
					r.death === 1 &&
					r.by === foe &&
					rulers[i + 1]?.from >= w.from &&
					rulers[i + 1].from <= w.to
			);
			if (k >= 0) return { realm, k };
		}
		return null;
	};

	/** How a war went: what is most worth telling first. */
	const course = (w: WarInfo, key: string, turn: number) => {
		const [, cell, dead] = w.battle;
		const out: string[] = [];
		const lost = [w.defender, w.attacker].flatMap((realm) =>
			realms[realm].moves
				.filter((m) => m.reason === 9 && m.year >= w.from && m.year <= w.to)
				.map(({ year, cell }) => [name(realm), by(seat(realm, year - 1)), by(cell)])
		)[0];
		if (lost && lost[1] !== lost[2])
			out.push(
				`${lost[0]} loses ${lost[1]}, its capital, and is ruled from ${lost[2]} after that.`
			);
		const fell = slain(w);
		if (fell) {
			const { rulers } = realms[fell.realm];
			out.push(
				`${rulers[fell.k].name} of ${name(fell.realm)} is killed in the field, and ${rulers[fell.k + 1].name}, ${kin(fell.realm, fell.k + 1)}, fights on.`
			);
		}
		const [against, along] = [w.against, w.with].map((r) => row(r.map(name)));
		if (against)
			out.push(
				say(
					`${key}against`,
					[
						`${against} ${w.against.length > 1 ? 'come' : 'comes'} to the help of ${name(w.defender)}.`,
						`${name(w.defender)} has ${against} on its side.`,
						`${name(w.defender)} does not fight alone: ${against} ${w.against.length > 1 ? 'send' : 'sends'} soldiers.`
					],
					turn
				)
			);
		if (along)
			out.push(
				turn % 2
					? `${name(w.attacker)} has the help of ${along}.`
					: `${along} ${w.with.length > 1 ? 'join' : 'joins'} the attack.`
			);
		if (dead > 1000)
			out.push(
				say(
					`${key}field`,
					[
						`The worst day of it comes near ${by(cell)}, where ${count(dead)} people die.`,
						`${count(dead)} people die in one battle near ${by(cell)}.`,
						`The armies meet near ${by(cell)}, and leave ${count(dead)} dead there.`,
						`Near ${by(cell)} ${count(dead)} people fall in a single battle.`
					],
					turn
				)
			);
		const began = reigning(doc, w.attacker, w.from);
		const reigns = reigning(doc, w.attacker, w.to) - began;
		if (reigns && w.to < doc.years && !(fell?.realm === w.attacker && fell.k === began)) {
			const more = reigns < 3 ? '' : ` ${number(reigns - 1)}`;
			out.push(
				ruler(w.attacker, w.from) +
					(turn % 2
						? ` is dead before it is over${more ? `, and so are the next${more} to rule` : ''}.`
						: ` does not live to see the end of it${more ? `, nor do the next${more} to rule` : ''}.`)
			);
		}
		const wed = doc.weddings.findLast(
			(m) => m.year < w.from && m.year > w.from - 60 && joins(m, w.attacker, w.defender)
		);
		if (wed && w.reason !== 11 && !w.broken)
			out.push(
				`Their houses have been joined by marriage since ${dated(history, wed.year)}, and it does not help.`
			);
		if (w.hired > 500)
			out.push(
				turn % 2
					? `Among the armies are ${count(w.hired)} soldiers who fight for whoever pays them.`
					: `${count(w.hired)} of the soldiers fight for pay, not for any realm.`
			);
		return out;
	};

	const fight = (w: WarInfo): Pick<Chapter, 'year' | 'cell' | 'spot'> =>
		w.battle[2] > 1000
			? { year: w.battle[0], cell: w.battle[1], spot: `battles/${wars.indexOf(w)}` }
			: { year: w.from, cell: seat(w.defender, w.from) };

	/**
	 * A war in a few sentences: who, why, how it went, what came of it, between what is said `first` and `last`. `turn`: how many the story
	 * has told before it; `one`: who began it, if the story has said who that is.
	 */
	const war = (
		w: WarInfo,
		key: string,
		{ turn = 0, first = '', last = '', one = who(w.attacker, w.from) } = {}
	) => {
		const long = years(w.to - w.from);
		const [end, cost, foe] = [result(w), count(w.dead), name(w.defender)];
		const close =
			w.to >= doc.years
				? 'The war goes on to this day.'
				: w.dead < 100
					? `After ${long} ${end}.`
					: say(
							`${key}close`,
							[
								`After ${long} ${end}. ${cost} people are dead.`,
								`It lasts ${long} and costs ${cost} lives. In the end ${end}.`,
								`When it is over, after ${long}, ${end}, and ${cost} people have died for it.`,
								`${cost} people die in ${long} of war, and then ${end}.`
							],
							turn
						);
		const start = say(
			`${key}start`,
			[
				`${one} attacks ${foe}`,
				`${one} marches against ${foe}`,
				`${one} sends an army into ${foe}`,
				`${one} goes to war with ${foe}`
			],
			turn
		);
		const parts = [first, `${start} ${why(w, key, turn)}.`, close, last].filter(Boolean);
		for (const more of course(w, key, turn).slice(0, 2))
			if ([...parts, more].join(' ').length < LONGEST) parts.splice(last ? -2 : -1, 0, more);
		return parts.join(' ');
	};

	/** How a realm ended, or how it stands. */
	const end = (realm: number): Chapter => {
		const { fate, ended, by: winner, why, rulers, founded } = realms[realm];
		if (!fate) return today(realm);
		const [key, last, home] = [name(realm), rulers.at(-1)!, seat(realm, ended)];
		const lasted = years(ended - founded);
		const stood = vary('stood', [
			`${key} had lasted ${lasted}, under ${number(rulers.length)} rulers.`,
			`From ${rulers[0].name} to ${last.name}, ${number(rulers.length)} rulers had held it for ${lasted}.`,
			`So ends a realm of ${lasted}.`,
			`It is ${lasted} since ${rulers[0].name} founded it.`
		]);
		if (fate === 2)
			return scene(
				vary('apart', ['The end', 'It comes apart', 'No one obeys']),
				ended,
				home,
				`${vary('falls', [
					`No enemy conquers ${key}. It falls apart ${BECAUSE[why]}: town after town stops paying and obeying ${last.name}, its last ruler.`,
					`${last.name} still gives orders in ${by(home)}, and no one carries them out. ${key} falls apart ${BECAUSE[why]}.`,
					`One morning ${by(home)} is the capital of nothing. ${key} has come apart ${BECAUSE[why]}, and ${last.name} is its last ruler.`
				])} ${stood}`,
				{ mood: 'winter' }
			);
		const [title, text] =
			fate === 1
				? [
						vary('over', ['The last day', 'The gates open', `The end of ${key}`]),
						vary('taken', [
							`The army of ${who(winner, ended)} takes ${town(home)}, the capital, and with it all that was left. ${last.name} is the last ruler of ${key}.`,
							`${last.name} has ruled ${key} for ${years(ended - last.from)} when ${who(winner, ended)} takes ${town(home)}, the capital. No one rules ${key} after that.`,
							`${last.name} cannot hold what is left. ${who(winner, ended)} takes ${town(home)}, the capital, and the realm with it.`,
							`It ends in ${by(home)}, the capital, ${lie(home)}. ${who(winner, ended)} takes the town, and ${last.name} is the last to have ruled ${key}.`
						])
					]
				: last.death === 4
					? [
							'Swallowed in peace',
							`${key} has long paid tribute to ${name(winner)}. Under ${last.name} the two become one realm, and ${ruler(winner, ended)} rules it.`
						]
					: [
							'The end of the family',
							`${last.name} ${FATES[last.death]}, and no heir is left. By an old marriage the throne goes to ${who(winner, ended)}, and ${key} becomes a part of ${name(winner)}.`
						];
		return scene(title, ended, home, `${text} ${stood}`, { mood: 'dusk' });
	};

	/** A realm in the last year. */
	const today = (realm: number): Chapter => {
		const now = at(doc.years);
		const held = now.realm.filter((r) => r === realm).length;
		const home = seat(realm, doc.years);
		const share = Math.round((100 * held) / mesh.water.filter((w) => !w).length);
		const [lord, land] = [
			ruler(realm, doc.years),
			share < 1 ? 'a small country' : `${share}% of all the land`
		];
		return scene(
			'Today',
			doc.years,
			home,
			vary('today', [
				`${name(realm)} still stands. ${lord} rules ${land} from ${town(home)}, where ${count(now.people[home])} people live.`,
				`${name(realm)} is there to this day. It holds ${land}, and ${lord} rules it from ${town(home)}, ${lie(home)}.`,
				`Of all this ${name(realm)} is still there: ${land}, ruled by ${lord} from ${town(home)}.`
			]),
			{ wide: true }
		);
	};

	/** What can be seen today of a realm that is gone: the greatest of its works, or the country round its last capital. */
	const remains = (realm: number): Chapter => {
		const [key, now] = [name(realm), at(doc.years)];
		const worth = ({ what, raised, robbed }: (typeof doc.monuments)[number]) =>
			(robbed ? 1.5 : 1) * ([2, 3, 2, 0, 0, 0, 1, 2, 1][what] + 2 * raised.length);
		const best = doc.monuments
			.filter((m) => m.realm === realm && worth(m))
			.sort((a, b) => worth(b) - worth(a))[0];
		const home = best?.cell ?? seat(realm, realms[realm].ended);
		const [people, lord, tongue] = [now.people[home], now.realm[home], now.folk[home]];
		const whose = lord < 0 ? 'has no ruler' : `belongs to ${name(lord)}`;
		const last = doc.faiths[realms[realm].rulers.at(-1)!.faith];
		const life =
			people < 20
				? `No one lives near ${by(home)} any more.`
				: vary('life', [
						`${upper(by(home))} ${whose}, and ${count(people)} people live in and around it.`,
						`${upper(by(home))} ${whose} now. ${count(people)} people live there and in the villages round it.`,
						`${count(people)} people live in and around ${by(home)} today. It ${whose}.`
					]) +
					(tongue === realms[realm].folk
						? vary('tongue', [
								` They still speak ${doc.folks[tongue].name}, as the founders of ${key} did.`,
								` Their language is still that of ${key}.`,
								` ${s(key)} language is still spoken there: ${doc.folks[tongue].name}.`
							])
						: last && doc.faiths[now.faith[home]] === last
							? vary('faith', [
									` They still pray to ${REVERES[last.reveres]}, as the last ruler of ${key} did.`,
									` The faith in ${last.name} has outlived ${key}.`
								])
							: '');
		if (!best)
			return scene(
				'Today',
				doc.years,
				home,
				`${life} ${vary('none', [
					`Nothing that ${key} built can be seen there now.`,
					`Of ${key} there is not a stone to see, only its name in the chronicles.`,
					`No one has found anything there that ${key} left behind.`
				])}`
			);
		const builder = realms[realm].rulers[best.ruler].name;
		const thing = {
			0: `the ring of stones that ${builder} set up`,
			1: `the mound over ${builder}`,
			2: `the temple that ${builder} began`,
			6: `the harbour light that ${builder} built`,
			7: `the library that ${builder} founded`,
			8: `the fort that ${builder} built`
		}[best.what]!;
		const form = best.raised.length ? GREATER[best.what][best.raised.length - 1] : '';
		return scene(
			vary('left', ['What is left', 'What one can still see', 'Today']),
			doc.years,
			home,
			`${
				best.robbed
					? `Of ${thing} only the lowest stones are left: people carried off the rest for houses of their own.`
					: vary('stands', [
							`${upper(thing)} still stands near ${by(home)}${form ? `, and has become ${form}` : ''}.`,
							`Near ${by(home)} one can still see ${thing}${form ? `. By now it is ${form}` : ''}.`,
							`What ${key} has left near ${by(home)} is ${thing}${form ? `. Today it is ${form}` : ''}.`
						])
			} ${life}`,
			{ spot: `works/${doc.monuments.indexOf(best)}` }
		);
	};

	return {
		...{ doc, mesh, history, towns, realms, wars, map },
		...{ name, ruler, who, seat, far, apart, where, town, by, lie, at, kin, heir, until, aged },
		...{ omen, war, fight, end, today, remains, volcanoes }
	};
}

/** Whether a wedding joined the houses of two realms. */
export const joins = (m: { realm: number; to: number }, a: number, b: number) =>
	(m.realm === a && m.to === b) || (m.realm === b && m.to === a);
