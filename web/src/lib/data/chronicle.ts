import {
	AGES,
	count,
	GOODS,
	REVERES,
	rulerOf,
	seatOf,
	GREATER,
	WORKS,
	type History,
	type Moment
} from './history.ts';
import { BECAUSE, cause, number, outcome } from './names.ts';

/** What a happening is about. */
export type About =
	'war' | 'realm' | 'ruler' | 'disaster' | 'work' | 'faith' | 'discovery' | 'trade';

/** Something that happened, told in a sentence. */
export interface Happening {
	about: About;
	year: number;
	/** The year it was over, if it went on. */
	to?: number;
	/** How much it matters: roughly, how many lives it changed. */
	weight: number;
	text: string;
	/** How it ended, once it is over. */
	outcome?: string;
	/** Of what goes on again and again: each further time is worth less telling. */
	theme?: string;
	/** Where. */
	cell: number;
	/** The realms it happened to. */
	realms: number[];
	/** How the realms it happened to tell it, where that is not the plain truth. */
	sides?: Record<number, string>;
	/** Whether no one there could write yet, so that songs tell of it. */
	song: boolean;
	/** What there is to see of it, as loadSpot takes it. */
	spot?: string;
}

/** What was found out, by the contract's numbers. */
const FOUND = [
	'sow and reap',
	'fire pots',
	'weave on a loom',
	'plough with oxen',
	'build wheels',
	'raise a sail',
	'cast bronze',
	'write',
	'ride horses',
	'keep a calendar',
	'smelt iron',
	'strike coins',
	'build arches',
	'grind grain with water',
	'blow glass',
	'plough heavy soil',
	'make paper',
	'steer by a compass',
	'grind grain with wind',
	'build castles of stone',
	'build clocks',
	'cast iron in blast furnaces'
];

/** What struck, by the contract's numbers, in one way or another; %s is where. */
const BLOWS = [
	['A plague breaks out%s'],
	['A volcano erupts%s'],
	['The harvest fails%s, and people starve', 'There is too little to reap%s, and people starve'],
	['The earth shakes%s', 'Houses fall%s when the earth shakes'],
	['A river floods the country%s', 'A river breaks its banks%s'],
	['%s is stormed and burnt'],
	['Raiders come over the border%s', 'Raiders burn farms and drive off the cattle%s'],
	['Ash from a volcano dims the sun, and summers are cold for years'],
	['Hired soldiers no one pays plunder the country%s']
];

/** How a realm tells of its reasons for a war, and of those of others. */
const CLAIMS: Record<number, [ours: string, theirs: string]> = {
	1: ['to take back what was always ours', 'out of greed for our fields'],
	2: ['for woods that were promised to us', 'to strip our woods'],
	3: ['for the metal it keeps from us', 'to steal our mines'],
	4: ['to bring it the true faith', 'to break our temples'],
	5: ['and all the world speaks of it', 'out of vanity'],
	6: ['to avenge our dead', 'for a quarrel long settled'],
	7: ['for bread, as our children starve', 'to empty our barns'],
	11: ['for a throne that is ours by blood', 'with a false claim to the throne'],
	13: ['to be free', 'breaking a sworn oath'],
	14: ['for safe roads and fair tolls', 'to rob our merchants'],
	18: ['to bring our own people home', 'to swallow us, because we speak alike']
};

const DECREES = [
	'has the laws written down',
	'strikes the first coins of the realm',
	'puts less silver in the coins to pay for a war'
];

/** What a ruler has done who got what they wanted, by AIMS. */
const OATHS: Record<number, string> = {
	2: 'takes revenge on %s by winning a war against it',
	6: 'no longer pays tribute to %s',
	7: 'takes the place where their faith began from %s'
};

/** Why a realm's seat moves, by the contract's numbers. */
const SEATS: Record<number, string> = {
	8: ', nearer to most of the people',
	9: ', because the old capital has fallen',
	14: ', where the merchants are',
	17: ', out of the reach of enemies'
};

/** Pilgrims a year worth telling of. */
const CROWD = 5000;

/** All that is worth telling of a world, in order. `towns`: their names, by cell. */
export function happenings(
	history: History,
	first: Moment,
	towns = new Map<number, string>()
): Happening[] {
	const { doc } = history;
	const { realms } = doc;
	const name = (realm: number) => realms[realm].name;
	const greatness = (realm: number) => 200 * realms[realm].rulers.length;
	const lands = first.people.length;
	const near = around(history, towns);
	const plagued = doc.disasters.filter(({ blow }) => blow === 0);
	const blow = ({ blow, cell, year, dead }: (typeof doc.disasters)[number]) => {
		const again =
			blow === 0 && plagued.some((d) => d.year < year && d.year > year - 150 && d.dead > dead);
		const ways = again ? ['The plague comes back%s'] : BLOWS[blow];
		return ways[(year + cell) % ways.length]
			.replace(/^%s/, towns.get(cell) ?? 'A city')
			.replace('%s', near(cell));
	};
	const of = (about: About, list: Omit<Happening, 'song' | 'about'>[]) =>
		list.map((h) => ({ ...h, about }));
	const out: Omit<Happening, 'song'>[] = [
		...of(
			'discovery',
			doc.discoveries.map(({ what, year, cell, realm }) => ({
				year,
				cell,
				weight: 30_000,
				text: `${realm < 0 ? AGES[what ? 1 : 0].people : `The people of ${name(realm)}`} learn to ${FOUND[what]}`,
				realms: realm < 0 ? [] : [realm]
			}))
		),
		...of(
			'disaster',
			doc.disasters.map((d) => ({
				year: d.year,
				cell: d.cell,
				weight: d.blow === 7 ? 20_000 : d.dead,
				theme: d.blow === 0 ? 'plague' : undefined,
				text: `${blow(d)}${d.dead ? `: ${count(d.dead)} dead` : ''}`,
				realms: []
			}))
		),
		...of(
			'disaster',
			doc.lakes.map(({ cell, from, to, dead, homeless, lava }, number) => ({
				year: from,
				to,
				cell,
				spot: `lakes/${number}`,
				weight: to - from > 100 ? 1200 + homeless : dead,
				text:
					to === from
						? `${lava ? 'Lava' : 'A landslide'} dams a valley${near(cell)}; weeks later the lake behind it bursts out${dead ? `: ${count(dead)} dead` : ''}`
						: `${lava ? 'Lava' : 'A landslide'} dams a valley${near(cell)}, and a lake fills it ${to === doc.years ? 'to this day' : `for ${count(to - from)} years`}${homeless ? `; ${count(homeless)} people lose their homes under it` : ''}`,
				realms: []
			}))
		),
		...of(
			'trade',
			doc.markets
				.filter(({ silted }) => silted)
				.map(({ cell, from, to, silted }) => ({
					year: silted,
					cell,
					weight: 600 + to - from,
					text: `A river fills the harbour${near(cell)} with silt from the fields, and the ships go elsewhere`,
					realms: []
				}))
		),
		...of(
			'trade',
			doc.markets.map(({ cell, from, to, good, port }) => ({
				year: from,
				cell,
				weight: 300 + to - from,
				text: port
					? `A port${near(cell)} grows rich on ships laden with ${GOODS[good]}`
					: `A market town${near(cell)} grows on the trade in ${GOODS[good]}`,
				realms: []
			}))
		),
		...of(
			'trade',
			doc.mines
				.filter(({ metal }) => metal === 2 || metal === 4)
				.map(({ cell, opened, closed, metal }) => ({
					year: opened,
					cell,
					weight: 300 + closed - opened,
					text: `People find ${metal === 2 ? 'silver' : 'gems'}${near(cell)}, and ${closed === doc.years ? 'dig there to this day' : `dig there for ${count(closed - opened)} years`}`,
					realms: []
				}))
		),
		...of(
			'war',
			doc.wars.map((w, number) => ({
				spot: w.battle[2] > 0 ? `battles/${number}` : undefined,
				year: w.from,
				to: w.to,
				cell: seatOf(realms[w.defender], w.from),
				weight: 3 * w.dead,
				theme: `war ${w.attacker}`,
				sides: {
					[w.attacker]: `${rulerOf(realms[w.attacker], w.from).name} leads us against ${name(w.defender)}, ${CLAIMS[w.reason][0]}`,
					[w.defender]: `${name(w.attacker)} falls upon us, ${CLAIMS[w.reason][1]}`
				},
				text:
					`${rulerOf(realms[w.attacker], w.from).name} of ${name(w.attacker)} ${w.broken ? 'breaks an old friendship and ' : ''}attacks ${name(w.defender)} ${cause(history, w, near)}` +
					(w.hired > 500 ? `, with ${count(w.hired)} hired soldiers in the field` : '') +
					(w.against.length
						? `. ${listed(w.against.map(name))} help${w.against.length > 1 ? '' : 's'} ${name(w.defender)}`
						: ''),
				outcome: outcome(history, w),
				realms: [w.attacker, w.defender, ...w.with, ...w.against]
			}))
		),
		...of(
			'war',
			doc.wars.flatMap((war, number) => {
				const [year, cell, dead] = war.battle;
				if (!(dead > 1000)) return [];
				const [won, lost] = history.victor(war);
				return {
					spot: `battles/${number}`,
					year,
					cell,
					weight: dead,
					text: `${name(won)} defeats ${name(lost)} in a battle${near(cell)}: ${count(dead)} dead`,
					// Winners count the dead high, losers the enemy.
					sides: {
						[won]: `We scatter the host of ${name(lost)} and kill ${count(3 * dead)}`,
						[lost]: `${name(won)} comes with ten times our number, and we give ground with honour`
					},
					realms: [won, lost]
				};
			})
		),
		...of(
			'disaster',
			doc.disasters.flatMap(({ year, cell, blow, dead }, number) => {
				const siege = blow === 5 && history.siege({ year, cell });
				if (!siege) return [];
				return {
					spot: `camps/${number}`,
					year: year - 1,
					cell,
					weight: dead,
					text: `An army of ${name(siege.won)} lays siege to ${towns.get(cell) ?? 'a city'}, which belongs to ${name(siege.lost)}`,
					realms: [siege.won, siege.lost]
				};
			})
		),
		...of(
			'realm',
			doc.bonds.map(({ vassal, lord, from }) => ({
				year: from,
				cell: seatOf(realms[vassal], from),
				weight: greatness(vassal),
				text: `${name(vassal)} pays tribute to ${name(lord)}`,
				realms: [vassal, lord]
			}))
		),
		...of(
			'war',
			doc.revolts.map(({ year, cell, realm, reason, dead }) => ({
				year,
				cell,
				weight: dead,
				theme: `rise ${realm}`,
				text: `People${near(cell)} rise against ${name(realm)} ${BECAUSE[reason]}. The rising is put down: ${count(dead)} dead`,
				sides: {
					[realm]: `Robbers and fools trouble the country${near(cell)}, and are punished`
				},
				realms: [realm]
			}))
		),
		...of(
			'realm',
			doc.leagues.map(({ from, realms: towns }) => ({
				year: from,
				cell: seatOf(realms[towns[1]], from),
				weight: 3000,
				text: `The free towns ${listed(towns.slice(0, 2).map(name))} swear to defend each other`,
				realms: towns
			}))
		),
		...of(
			'ruler',
			doc.decrees.map(({ what, year, realm, ruler }) => ({
				year,
				cell: seatOf(realms[realm], year),
				weight: [600, 300, 400][what],
				text: `${realms[realm].rulers[ruler].name} of ${name(realm)} ${DECREES[what]}`,
				sides: what === 2 ? { [realm]: 'Prices rise, and no one knows why' } : undefined,
				realms: [realm]
			}))
		),
		...of(
			'work',
			doc.monuments.map(({ what, year, cell, realm, ruler }, number) => ({
				spot: `works/${number}`,
				year,
				cell,
				weight: [500, 300, 2000, 1000, 1500, 1500, 1500, 2500, 200][what],
				text:
					what === 1
						? `${name(realm)} buries ${realms[realm].rulers[ruler].name} under a mound`
						: `${realms[realm].rulers[ruler].name} of ${name(realm)} builds ${WORKS[what]}`,
				realms: [realm]
			}))
		),
		...of(
			'work',
			doc.monuments.flatMap(({ what, cell, year: begun, raised }, number) =>
				raised.map((year, k) => ({
					spot: `works/${number}`,
					year,
					cell,
					weight: [300, 900, 3000][k],
					text: `After generations of building, the ${what === 2 ? 'temple' : 'fort'}${near(cell)} is ${GREATER[what][k]}, ${count(year - begun)} years after it was begun`,
					realms: []
				}))
			)
		),
		...of(
			'work',
			doc.monuments.flatMap(({ what, cell, realm, robbed }, number) =>
				robbed
					? [
							{
								spot: `works/${number}`,
								year: robbed,
								cell,
								weight: 400,
								text: `People carry off the stones of ${WORKS[what]} that ${name(realm)} once built${near(cell)}, for houses of their own`,
								realms: []
							}
						]
					: []
			)
		),
		...of(
			'faith',
			doc.faiths.flatMap(({ name, cell, pilgrims }) => {
				const many = pilgrims.findIndex((n) => n > CROWD);
				return many < 0
					? []
					: [
							{
								year: many * doc.frame,
								cell,
								weight: 3000,
								text: `${count(pilgrims[many])} pilgrims a year walk to the place${near(cell)} where the faith in ${name} began`,
								realms: []
							}
						];
			})
		),
		...of(
			'faith',
			doc.faiths.map(({ name, reveres, cell, founded, parent }) => ({
				year: founded,
				cell,
				weight: 2500,
				text: `${parent < 0 ? 'A faith begins' : `Some of those who believe in ${doc.faiths[parent].name} begin a faith of their own`}${near(cell)}: its people pray to ${REVERES[reveres]}, and call it ${name}`,
				realms: []
			}))
		),
		...of(
			'faith',
			doc.folks.map(({ name, cell, founded, parent }) => ({
				year: founded,
				cell,
				weight: 1500,
				spot: parent < 0 ? `caves/${cell}` : undefined,
				text:
					parent < 0
						? `The ${name}, the first people, light their fires`
						: `The speech of the ${name} has drifted so far from that of the ${doc.folks[parent].name} that it is a language of its own`,
				realms: []
			}))
		)
	].filter(({ cell }) => cell < lands);
	realms.forEach((r, id) => {
		const stood = r.ended - r.founded;
		out.push({
			about: 'realm',
			year: r.founded,
			cell: r.seat,
			weight: r.parent < 0 ? 400 : 1000 + greatness(id),
			text:
				r.parent < 0
					? `${r.rulers[0].name} founds ${r.name}`
					: `${r.name}${r.order === 1 ? ', a free town,' : ''} breaks away from ${name(r.parent)} ${BECAUSE[r.reason]}`,
			realms: r.parent < 0 ? [id] : [id, r.parent]
		});
		if (r.fate)
			out.push({
				about: 'realm',
				year: r.ended,
				cell: seatOf(r, r.ended),
				weight: 2 * greatness(id),
				text:
					r.fate === 1
						? `${name(r.by)} conquers ${r.name}${stood > 99 ? `, which has lasted ${count(stood)} years` : ''}`
						: r.fate === 2
							? `${r.name}${stood > 99 ? `, ${count(stood)} years old,` : ''} falls apart ${BECAUSE[r.why]}`
							: r.rulers.at(-1)!.death === 4
								? `${r.name}, which has long paid tribute to ${name(r.by)}, becomes a part of it`
								: `${r.name} is left without an heir, and by marriage its throne goes to the ruler of ${name(r.by)}`,
				realms: r.fate === 2 ? [id] : [id, r.by]
			});
		r.moves.forEach(({ year, cell, reason }, k) => {
			const [from, to] = [r.moves[k - 1]?.cell ?? r.seat, cell].map((c) => towns.get(c));
			out.push({
				about: 'realm',
				year,
				cell,
				weight: greatness(id),
				text: `${rulerOf(r, year).name} moves the capital of ${r.name} ${from && to && from !== to ? `from ${from} to ${to}` : 'to another town'}${SEATS[reason]}`,
				realms: [id]
			});
		});
		r.rulers.forEach((ruler, i) => {
			if (ruler.done && OATHS[ruler.aim])
				out.push({
					about: 'ruler',
					year: ruler.done,
					cell: seatOf(r, ruler.done),
					weight: (1 + ruler.sworn) * greatness(id),
					text: `${ruler.name} of ${r.name} ${OATHS[ruler.aim].replace('%s', name(ruler.target))}${ruler.sworn ? `, as ${number(ruler.sworn)} ruler${ruler.sworn > 1 ? 's' : ''} before them had sworn to do` : ''}`,
					realms: [id, ruler.target]
				});
			const next = r.rulers[i + 1];
			if (!next || !ruler.death) return;
			const how = [
				'falls in battle',
				ruler.by === id
					? `is murdered by ${next.name}, ${['who', 'their child, who', 'their sibling, who', 'their cousin, who', 'who'][next.kin]} takes the throne`
					: ruler.by >= 0
						? `is murdered, and ${name(ruler.by)} is behind it`
						: 'is murdered, and no one finds out by whom',
				`is overthrown ${BECAUSE[next.rose]}`
			][ruler.death - 1];
			out.push({
				about: 'ruler',
				year: next.from,
				cell: seatOf(r, next.from),
				weight: (ruler.death === 2 ? 0.15 : 0.5) * greatness(id),
				text: `${ruler.name} of ${r.name} ${how}`,
				realms: [id]
			});
		});
	});
	return out
		.map((h) => ({ ...h, song: !history.writes(h.cell, h.year) }))
		.sort((a, b) => a.year - b.year);
}

const listed = (names: string[]) =>
	names.length < 3
		? names.join(' and ')
		: names.length === 3
			? `${names[0]}, ${names[1]} and ${names[2]}`
			: `${names.slice(0, 2).join(', ')} and ${number(names.length - 2)} others`;

/** What happened, as far as it is known by `year`, for `realm` in its own words if it has any. */
export const tell = (h: Happening, year: number, realm = -1): string =>
	(!h.song && h.sides?.[realm]) ||
	`${h.text}${h.outcome && (h.to ?? h.year) <= year ? `. ${h.outcome}` : ''}`;

/** What matters most in `year`: the weightiest thing going on or just past, fading over 60 years; or in words that a new age begins, or '' if nothing is. */
export function news(all: Happening[], ages: number[], year: number): Happening | string {
	const age = ages.findLastIndex((from) => from <= year);
	if (age > 0 && year - ages[age] < 60) return `The first ${AGES[age].people.toLowerCase()} appear`;
	let [best, most]: [number, Happening | string] = [0, ''];
	for (const h of all) {
		if (h.year > year) break;
		const weight = h.weight * (1 - Math.max(0, year - (h.to ?? h.year)) / 60);
		if (weight > best) [best, most] = [weight, h];
	}
	return most;
}

/** The `most` weightiest happenings from `from` to `to`, in order: all, or one realm's. */
export function told(
	all: Happening[],
	from: number,
	to: number,
	most: number,
	realm = -1
): Happening[] {
	const found = all.filter(
		(h) => h.year >= from && h.year <= to && (realm < 0 || h.realms.includes(realm))
	);
	const seen = new Map<string, number>();
	const worth = new Map<Happening, number>();
	for (const h of found.toSorted((a, b) => b.weight - a.weight)) {
		const times = (h.theme && seen.get(h.theme)) || 0;
		if (h.theme) seen.set(h.theme, times + 1);
		worth.set(h, h.weight / (1 + times) ** 2);
	}
	const least = [...worth.values()].sort((a, b) => b - a)[most - 1] ?? 0;
	return found.filter((h) => worth.get(h)! >= least).slice(0, most);
}

/** Says of a cell which town it lies near, as " near X", or '' if none is. */
export function around({ mesh: { sites } }: History, towns: Map<number, string>) {
	const known = new Map<number, string>();
	return (cell: number): string => {
		let text = known.get(cell);
		if (text === undefined) {
			const [x, y] = [sites[2 * cell], sites[2 * cell + 1]];
			let [best, least] = [-1, Infinity];
			for (const c of towns.keys()) {
				const far = Math.hypot(sites[2 * c] - x, sites[2 * c + 1] - y);
				if (far < least) [best, least] = [c, far];
			}
			text = least > NEAR ? '' : ` ${best === cell ? 'at' : 'near'} ${towns.get(best)}`;
			known.set(cell, text);
		}
		return text;
	};
}
/** How far off a town may be to say where something was, map units. */
export const NEAR = 120;
