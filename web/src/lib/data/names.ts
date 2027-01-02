import type { HistoryDocument, RealmInfo, WarInfo } from './contract.ts';
import { count, dated, GOODS, type History } from './history.ts';

/** Which ruler of `realm`, by number in its line, ruled in `year`. */
export const reigning = ({ realms }: HistoryDocument, realm: number, year: number): number =>
	Math.max(
		0,
		realms[realm].rulers.findLastIndex((r) => r.from <= year)
	);

/** What people call a ruler for what they did, or ''. */
export function byname({ realms, wars, decrees }: HistoryDocument, realm: number, k: number) {
	const { rulers, ended } = realms[realm];
	const { from, born, death, gift, aim, done, tax } = rulers[k];
	const until = rulers[k + 1]?.from ?? ended;
	const before = rulers[k - 1];
	if (wars.some((w) => w.broken && w.attacker === realm && w.from >= from && w.from < until))
		return 'the Faithless';
	if (before?.death === 2 && before.by === realm) return 'the Usurper';
	if (done)
		return [
			'',
			'',
			'the Avenger',
			'the Conqueror',
			'the Builder',
			'the Golden',
			'the Free',
			'the Blessed',
			'the Uniter'
		][aim];
	if (decrees.some((d) => d.what === 0 && d.realm === realm && d.ruler === k))
		return 'the Lawgiver';
	if (from - born < 12) return 'the Child';
	if (until - from > 40) return 'the Old';
	if (death === 1 && gift === 0) return 'the Bold';
	if (gift === 3 && tax >= 12) return 'the Greedy';
	return '';
}

/** A ruler's name and byname. */
export const named = (doc: HistoryDocument, realm: number, k: number): string =>
	`${doc.realms[realm].rulers[k].name} ${byname(doc, realm, k)}`.trim();

/** Why a region broke away, a rising began, a ruler fell or a realm fell apart, by the contract's numbers. */
export const BECAUSE: Record<number, string> = {
	2: 'because wood has run short',
	4: 'because people there follow another faith',
	7: 'because people go hungry',
	8: 'because the country is ruled from too far away',
	9: 'because people there never accepted being conquered',
	10: 'because the country is badly ruled',
	11: 'because the throne is disputed',
	12: 'because people there speak another language',
	15: 'because taxes are too high',
	16: 'because farmers have lost their freedom'
};

/** Why a war was begun: what follows "attacks X", where "its" is X's and "their" the attacker's. `near`: says where a cell is, if that is known. */
export function cause(
	history: History,
	war: WarInfo,
	near: (cell: number) => string = () => ''
): string {
	const { attacker, defender, from, reason, wrong, since, over } = war;
	const { faiths, realms } = history.doc;
	const { rulers } = realms[attacker];
	if (reason === 4) {
		const faith = faiths[rulers[reigning(history.doc, attacker, from)].faith];
		if (!faith) return 'to spread their faith'; // they came to it while they ruled
		const { name, cell } = faith;
		return history.owners(cell, from)[0] === defender
			? `to take the place where their faith in ${name} began`
			: `to spread their faith in ${name}`;
	}
	if (reason === 6) {
		const dead = rulers.findLast((r, k) => r.by === defender && rulers[k + 1]?.from <= from)?.name;
		const then = `in ${dated(history, since)}`;
		return [
			'over an old quarrel',
			'in revenge for the years they lived under its rule',
			`in revenge for the land it took ${then}`,
			`to punish it for breaking away ${then}`,
			`in revenge, because it did not come to their help ${then}`,
			`to avenge ${dead}, whom its army killed ${then}`,
			`to avenge the loss of their capital ${then}`,
			`in revenge, because it betrayed them ${then}`,
			`to avenge the murder of ${dead} ${then}`
		][dead || ![5, 8].includes(wrong) ? wrong : 0];
	}
	if (reason === 14)
		return `to take the market town${near(over[0])} that takes toll on the ${GOODS[over[1]]} they buy`;
	const why: Record<number, string> = {
		1: 'to take its land',
		2: 'to take its woods',
		3: 'to take its mines',
		5: 'to win glory',
		7: 'to take its grain, as their own harvests have failed',
		11: 'to claim its throne',
		13: 'to stop paying it tribute',
		18: 'to unite all who speak their language'
	};
	return why[reason];
}

/** Who holds the town a war over trade was about, once it is over. */
export const tolled = (history: History, { over, to }: WarInfo) => history.owners(over[0], to)[1];

/** How a war ended, in a sentence. */
export function outcome(history: History, war: WarInfo): string {
	const { doc } = history;
	const { attacker, defender, to, from, won, dead, against, reason } = war;
	const [a, d] = [doc.realms[attacker], doc.realms[defender]];
	const gone = (r: RealmInfo) => r.fate === 1 && r.ended >= from && r.ended <= to + 10;
	const long =
		to - from > 1
			? `After ${number(to - from)} years of war`
			: to > from
				? 'After a year of war'
				: 'Within a year';
	const end =
		to >= doc.years
			? 'the war still goes on'
			: gone(d) && d.by === attacker
				? `${a.name} has conquered ${d.name}`
				: gone(a) && [defender, ...against].includes(a.by)
					? `${a.name} itself is conquered by ${doc.realms[a.by].name}`
					: won > 11
						? `${a.name} has won a great deal of land`
						: won > 2
							? `${a.name} has won land`
							: won > 0
								? `${a.name} has won a little land`
								: won < -2
									? `${a.name} has lost land of its own`
									: won < 0
										? `${a.name} has lost a little land of its own`
										: 'neither side has won anything';
	const tolls = reason === 14 && won > 0 && to < doc.years && tolled(history, war) === attacker;
	return `${long} ${end}${tolls ? ', and the tolls with it' : ''}${dead > 100 ? `, and ${count(dead)} people are dead` : ''}.`;
}

/** Small numbers in words. */
export const number = (n: number): string =>
	'no,one,two,three,four,five,six,seven,eight,nine,ten,eleven,twelve'.split(',')[n] ?? `${n}`;

/** What rulers want most, by the contract's numbers; %s is the realm it is about. */
export const AIMS = [
	'',
	'to keep what their house has',
	'to take revenge on %s',
	'to rule more land than their parents did',
	'to build something that will last',
	'to see their markets grow',
	'to stop paying tribute to %s',
	'to take the holy place of their faith from %s',
	'to unite %s and all others who speak their language under one ruler',
	'to be safe from %s'
];
