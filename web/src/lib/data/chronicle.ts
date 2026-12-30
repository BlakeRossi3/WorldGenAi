import {
	AGES,
	count,
	GOODS,
	REASONS,
	REVERES,
	rulerOf,
	seatOf,
	WORKS,
	type History,
	type Moment
} from './history.ts';
import type { WarInfo } from './contract.ts';

/** Something that happened, told in a sentence. */
export interface Happening {
	year: number;
	/** The year it was over, if it went on. */
	to?: number;
	/** How much it matters: roughly, how many lives it changed. */
	weight: number;
	text: string;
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

const BLOWS = [
	'Plague',
	'A volcano erupts',
	'Famine',
	'An earthquake',
	'A river floods',
	'A city is stormed and burnt',
	'Raiders come over the border',
	'Ash dims the sun, and summers are cold for years',
	'Hired soldiers no one pays plunder the land'
];

/** How a realm tells of its reasons for a war, and of those of others. */
const CLAIMS: Record<number, [ours: string, theirs: string]> = {
	1: ['to take back what was always ours', 'out of greed for our fields'],
	2: ['for woods that were promised to us', 'to strip our woods'],
	3: ['for the metal it keeps from us', 'to steal our mines'],
	4: ['to bring it the true faith', 'to break our temples'],
	5: ['and all the world speaks of it', 'out of vanity'],
	6: ['to avenge our dead', 'for a quarrel long settled'],
	11: ['for a throne that is ours by blood', 'with a false claim to the throne'],
	13: ['to be free', 'breaking a sworn oath'],
	14: ['for safe roads and fair tolls', 'to rob our merchants']
};

const DECREES = [
	'has the laws written down',
	'strikes the first coins of the realm',
	'puts less silver in the coins to pay for a war'
];

/** Why a realm's seat moves, by REASONS. */
const SEATS: Record<number, string> = {
	8: ', nearer to most of the people',
	9: ' after the old one has fallen',
	14: ', where the merchants are',
	17: ', out of the reach of raiders and armies'
};

/** Pilgrims a year worth telling of. */
const CROWD = 5000;

/** All that is worth telling of a world, in order. */
export function happenings(history: History, first: Moment): Happening[] {
	const { doc } = history;
	const { realms } = doc;
	const name = (realm: number) => realms[realm].name;
	const greatness = (realm: number) => 200 * realms[realm].rulers.length;
	const lands = first.people.length;
	const aim = ({ reason, attacker, defender, from }: WarInfo) => {
		if (reason === 11) return 'its throne';
		const faith = reason === 4 && doc.faiths[rulerOf(realms[attacker], from).faith];
		return faith && history.owners(faith.cell, from)[0] === defender
			? `the place where the faith of ${faith.name} began`
			: REASONS[reason];
	};
	const out: Omit<Happening, 'song'>[] = [
		...doc.discoveries.map(({ what, year, cell, realm }) => ({
			year,
			cell,
			weight: 30_000,
			text: `${realm < 0 ? AGES[what ? 1 : 0].people : `The people of ${name(realm)}`} learn to ${FOUND[what]}`,
			realms: realm < 0 ? [] : [realm]
		})),
		...doc.disasters.map(({ year, cell, blow, dead }) => ({
			year,
			cell,
			weight: blow === 7 ? 20_000 : dead,
			text: `${BLOWS[blow]}${dead ? `: ${count(dead)} dead` : ''}`,
			realms: []
		})),
		...doc.lakes.map(({ cell, from, to, dead, homeless, lava }, number) => ({
			year: from,
			to,
			cell,
			spot: `lakes/${number}`,
			weight: to - from > 100 ? 1200 + homeless : dead,
			text:
				to === from
					? `${lava ? 'Lava' : 'A landslide'} dams a valley; weeks later the lake bursts out${dead ? `: ${count(dead)} dead` : ''}`
					: `${lava ? 'Lava' : 'A landslide'} dams a valley, and a lake fills it for ${to === doc.years ? 'good' : `${count(to - from)} years`}${homeless ? `; ${count(homeless)} people lose their homes under it` : ''}`,
			realms: []
		})),
		...doc.markets
			.filter(({ silted }) => silted)
			.map(({ cell, from, to, silted }) => ({
				year: silted,
				cell,
				weight: 600 + to - from,
				text: 'Silt from the fields up the river closes a harbour, and its ships go elsewhere',
				realms: []
			})),
		...doc.markets.map(({ cell, from, to, good, port }) => ({
			year: from,
			cell,
			weight: 300 + to - from,
			text: port
				? `Ships laden with ${GOODS[good]} make a port rich`
				: `A market town grows on the trade in ${GOODS[good]}`,
			realms: []
		})),
		...doc.wars.map((w) => ({
			year: w.from,
			to: w.to,
			cell: seatOf(realms[w.defender], w.from),
			weight: 3 * w.dead,
			sides: {
				[w.attacker]: `${rulerOf(realms[w.attacker], w.from).name} leads us against ${name(w.defender)}, ${CLAIMS[w.reason][0]}`,
				[w.defender]: `${name(w.attacker)} falls upon us, ${CLAIMS[w.reason][1]}`
			},
			text:
				`${rulerOf(realms[w.attacker], w.from).name} of ${name(w.attacker)} attacks ${name(w.defender)} for ${aim(w)}` +
				(w.against.length
					? `, and ${listed(w.against.map(name))} help${w.against.length > 1 ? '' : 's'} defend it`
					: '') +
				(w.hired > 500 ? `; ${count(w.hired)} hired soldiers fight in it` : ''),
			realms: [w.attacker, w.defender, ...w.with, ...w.against]
		})),
		...doc.wars.flatMap((war, number) => {
			const [year, cell, dead] = war.battle;
			if (!(dead > 1000)) return [];
			const [won, lost] = history.victor(war);
			return {
				spot: `battles/${number}`,
				year,
				cell,
				weight: dead,
				text: `${name(won)} defeats ${name(lost)} in battle: ${count(dead)} dead`,
				// Winners count the dead high, losers the enemy.
				sides: {
					[won]: `We scatter the host of ${name(lost)} and kill ${count(3 * dead)}`,
					[lost]: `${name(won)} comes with ten times our number, and we give ground with honour`
				},
				realms: [won, lost]
			};
		}),
		...doc.disasters.flatMap(({ year, cell, blow, dead }, number) => {
			const siege = blow === 5 && history.siege({ year, cell });
			if (!siege) return [];
			return {
				spot: `camps/${number}`,
				year: year - 1,
				cell,
				weight: dead,
				text: `An army of ${name(siege.won)} camps before a city of ${name(siege.lost)}`,
				realms: [siege.won, siege.lost]
			};
		}),
		...doc.bonds.map(({ vassal, lord, from }) => ({
			year: from,
			cell: seatOf(realms[vassal], from),
			weight: greatness(vassal),
			text: `${name(vassal)} pays tribute to ${name(lord)}`,
			realms: [vassal, lord]
		})),
		...doc.revolts.map(({ year, cell, realm, reason, dead }) => ({
			year,
			cell,
			weight: dead,
			text: `The people of ${name(realm)} rise over ${REASONS[reason]} and are put down: ${count(dead)} dead`,
			sides: {
				[realm]: 'Robbers and fools trouble the country, and are punished'
			},
			realms: [realm]
		})),
		...doc.leagues.map(({ from, realms: towns }) => ({
			year: from,
			cell: seatOf(realms[towns[1]], from),
			weight: 3000,
			text: `The free towns ${listed(towns.slice(0, 2).map(name))} swear to stand together`,
			realms: towns
		})),
		...doc.decrees.map(({ what, year, realm, ruler }) => ({
			year,
			cell: seatOf(realms[realm], year),
			weight: [600, 300, 400][what],
			text: `${realms[realm].rulers[ruler].name} of ${name(realm)} ${DECREES[what]}`,
			sides: what === 2 ? { [realm]: 'Prices rise, and no one knows why' } : undefined,
			realms: [realm]
		})),
		...doc.monuments.map(({ what, year, cell, realm, ruler }, number) => ({
			spot: `works/${number}`,
			year,
			cell,
			weight: [500, 300, 2000, 1000, 1500, 1500, 1500, 2500, 200][what],
			text:
				what === 1
					? `${name(realm)} buries ${realms[realm].rulers[ruler].name} under a mound`
					: `${realms[realm].rulers[ruler].name} of ${name(realm)} builds ${WORKS[what]}`,
			realms: [realm]
		})),
		...doc.monuments.flatMap(({ what, cell, realm, robbed }, number) =>
			robbed
				? [
						{
							spot: `works/${number}`,
							year: robbed,
							cell,
							weight: 400,
							text: `People carry off the stones of ${WORKS[what]} that ${name(realm)} built, for houses of their own`,
							realms: []
						}
					]
				: []
		),
		...doc.faiths.flatMap(({ name, cell, pilgrims }) => {
			const many = pilgrims.findIndex((n) => n > CROWD);
			return many < 0
				? []
				: [
						{
							year: many * doc.frame,
							cell,
							weight: 3000,
							text: `${count(pilgrims[many])} pilgrims a year walk to where the faith of ${name} began`,
							realms: []
						}
					];
		}),
		...doc.faiths.map(({ name, reveres, cell, founded, parent }) => ({
			year: founded,
			cell,
			weight: 2500,
			text: `The faith of ${name}, of ${REVERES[reveres]}, ${parent < 0 ? 'begins' : `parts from that of ${doc.faiths[parent].name}`}`,
			realms: []
		})),
		...doc.folks.map(({ name, cell, founded, parent }) => ({
			year: founded,
			cell,
			weight: 1500,
			spot: parent < 0 ? `caves/${cell}` : undefined,
			text:
				parent < 0
					? `The ${name}, the first people, light their fires`
					: `The ${name} no longer speak as the ${doc.folks[parent].name} do`,
			realms: []
		}))
	].filter(({ cell }) => cell < lands);
	realms.forEach((r, id) => {
		out.push({
			year: r.founded,
			cell: r.seat,
			weight: r.parent < 0 ? 400 : 1000 + greatness(id),
			text:
				r.parent < 0
					? `${r.rulers[0].name} founds ${r.name}`
					: `${r.name}${r.order === 1 ? ', a free town,' : ''} breaks away from ${name(r.parent)} over ${REASONS[r.reason]}`,
			realms: r.parent < 0 ? [id] : [id, r.parent]
		});
		if (r.fate)
			out.push({
				year: r.ended,
				cell: seatOf(r, r.ended),
				weight: 2 * greatness(id),
				text:
					r.fate === 1
						? `${name(r.by)} conquers ${r.name}`
						: r.fate === 2
							? `${r.name} falls apart over ${REASONS[r.why]}`
							: `${r.name} passes to the rulers of ${name(r.by)}`,
				realms: r.fate === 2 ? [id] : [id, r.by]
			});
		for (const { year, cell, reason } of r.moves)
			out.push({
				year,
				cell,
				weight: greatness(id),
				text: `${rulerOf(r, year).name} moves the seat of ${r.name} to another town${SEATS[reason]}`,
				realms: [id]
			});
		r.rulers.forEach((ruler, i) => {
			const how = ['', 'falls in battle', 'is murdered', 'is overthrown'][ruler.death];
			const next = r.rulers[i + 1];
			if (how && next)
				out.push({
					year: next.from,
					cell: seatOf(r, next.from),
					weight: (ruler.death === 2 ? 0.15 : 0.5) * greatness(id),
					text: `${ruler.name} of ${r.name} ${how}${next.rose ? ` over ${REASONS[next.rose]}` : ''}`,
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
		: `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;

/** What matters most in `year`: the weightiest thing going on or just past, fading over 60 years; '' if nothing is. */
export function news(all: Happening[], ages: number[], year: number): string {
	const age = ages.findLastIndex((from) => from <= year);
	if (age > 0 && year - ages[age] < 60) return `The first ${AGES[age].people.toLowerCase()} appear`;
	let [best, text] = [0, ''];
	for (const h of all) {
		if (h.year > year) break;
		const weight = h.weight * (1 - Math.max(0, year - (h.to ?? h.year)) / 60);
		if (weight > best) [best, text] = [weight, h.text];
	}
	return text;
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
	const least = found.map((h) => h.weight).sort((a, b) => b - a)[most - 1] ?? 0;
	return found.filter((h) => h.weight >= least).slice(0, most);
}
