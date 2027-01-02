import { count, dated, REVERES, seatOf, WORKS, type History } from './history.ts';
import { number } from './names.ts';

/** A tale told at a place, and what is behind it. */
export interface Legend {
	tale: string;
	truth: string;
}

/** Years before those who were there and those they told are gone, and a tale grows. */
const OLD = 250;
/** People it takes for a village to be told of. */
export const HAMLET = 20;
/** How far off its place a tale is told, map units. */
const NEAR = 45;

/** What is told of a disaster, by the contract's numbers, if it killed more than `least`. */
const BLOWS: Record<
	number,
	{ weight: number; least: number; truth: string; tales: string[] } | undefined
> = {
	0: {
		...{ weight: 4, least: 20_000, truth: 'a plague began' },
		tales: [
			'A woman in grey went from house to house with a broom. Where she swept, no one was left.',
			'Death came over the hill as a pedlar, with a pack of ribbons. Every child who chose one fell ill that night.',
			'Two crows sat on the well and counted. When they had counted everyone, they flew on to the next village.'
		]
	},
	1: {
		...{ weight: 9, least: 0, truth: 'a volcano erupted' },
		tales: [
			'The mountain is the lid of a smith’s hearth. Once he struck too hard, and the sky burnt for a year.',
			'A giant sleeps under the mountain. When someone stole his ring, he turned over and buried three valleys.',
			'The mountain was in love with the moon. When she would not come down, it threw fire at her.'
		]
	},
	2: {
		...{ weight: 3, least: 3000, truth: 'the harvest failed' },
		tales: [
			'A miller once cheated the wind of its share. It did not blow for a year, and no ear of corn was filled.',
			'The corn mother sat down at a table here, and no one gave her bread. She went away for a year, and the fields went with her.'
		]
	},
	3: {
		...{ weight: 5, least: 300, truth: 'the earth shook' },
		tales: [
			'The world lies on the back of an old bull. Once a fly bit him, and he shook his skin.',
			'Two brothers ploughed over their father’s grave. He sat up, and every house fell down.'
		]
	},
	4: {
		...{ weight: 4, least: 500, truth: 'a river flooded the country' },
		tales: [
			'The river once came into the village to look for its daughter, who had married a fisherman. It took her back, and him too.',
			'An old woman asked the ferryman to take her across for nothing, and he laughed. By evening there was only river.'
		]
	},
	5: {
		...{ weight: 7, least: 0, truth: 'a city was stormed and burnt' },
		tales: [
			'The richest city in the world stood here. It turned a beggar away at the gate, and by morning it was ashes.',
			'Every house in the city had a golden roof. The sun grew jealous, and set them all alight.',
			'They say a child let the enemy in, for a promise of honey, and still knocks at doors on windy nights.',
			'The city never fell. Its gates sank into the ground, and on one night a year they open.'
		]
	},
	6: {
		...{ weight: 3, least: 1000, truth: 'raiders plundered the country' },
		tales: [
			'The raiders had no faces under their helmets. Whoever leaves a light in the window in autumn shows them the way back.',
			'A girl led the raiders into the marsh with a lantern. The light is still seen there, and no one follows it.'
		]
	},
	8: {
		...{ weight: 4, least: 500, truth: 'soldiers no one had paid plundered the country' },
		tales: [
			'A lord paid his soldiers with leaves that looked like gold. In the morning they saw what they had, and came back for the rest.'
		]
	}
};

/**
 * What people tell in `cell` in `year` of what happened long ago near by, the greatest first (TIME-065), one tale of a kind. A tale lives
 * as long as people do there: where the land lay empty for a while since, no one knows it any more.
 */
export function legends(history: History, cell: number, year: number, most = 2): Legend[] {
	const { doc, mesh } = history;
	const found: (Legend & { weight: number; kind: string })[] = [];
	const tell = (
		[kind, when, where, weight]: [kind: string, when: number, where: number, weight: number],
		truth: string,
		tales: string[]
	): void => {
		const far = Math.hypot(
			...[0, 1].map((k) => mesh.sites[2 * where + k] - mesh.sites[2 * cell + k])
		);
		if (when > year - OLD || far > NEAR || !history.lived(cell, when, year)) return;
		found.push({
			...{ kind, tale: tales[((when / 10 + where) % tales.length) | 0] },
			truth: `In ${dated(history, when)} ${truth}`,
			weight: weight / (1 + far / 15)
		});
	};
	for (const { blow, year: when, cell: where, dead } of doc.disasters) {
		const of = BLOWS[blow];
		if (of && dead >= of.least)
			tell(
				[`blow ${blow}`, when, where, of.weight],
				`${of.truth}${dead ? `: ${count(dead)} dead` : ''}`,
				of.tales
			);
	}
	for (const { cell: where, from, to, dead, homeless } of doc.lakes)
		if (homeless >= HAMLET && year < to)
			tell(
				['lake', from, where, 12],
				`a landslide dammed the valley: ${count(homeless)} people lost their homes`,
				[
					history.craftAt(where, from) >= 3.5
						? 'A village lies under the lake. On still nights you can hear its bells.'
						: 'A village lies under the lake. On still nights you can hear its drums, and cattle lowing.'
				]
			);
		else if (dead > 50)
			tell(['flood', to, where, 6], `a lake burst through its dam: ${count(dead)} dead`, [
				'A serpent lay across the valley and drank the river. When a shepherd killed it, all it had drunk came out at once.'
			]);
	for (const war of doc.wars) {
		const [when, where, dead] = war.battle;
		if (!(dead > 1000)) continue;
		const [won, lost] = history.victor(war).map((realm) => doc.realms[realm].name);
		tell(['battle', when, where, 5], `${won} defeated ${lost}: ${count(dead)} dead`, [
			`On the longest night the host of ${lost} still forms its ranks out there, and waits for its ruler.`,
			'So many fell that the river ran red for three days, and red flowers have grown there since.',
			`The ravens had told ${lost} how it would end, but no one there spoke their language any more.`,
			'A drummer was forgotten there. When thunder comes from a clear sky, it is he, asking whether he may stop.'
		]);
	}
	for (const { what, year: when, cell: where, realm, ruler, robbed } of doc.monuments) {
		const builder = doc.realms[realm].rulers[ruler].name;
		const truth = `${builder} of ${doc.realms[realm].name} built ${WORKS[what]}`;
		if (what === 0)
			tell(['stones', when, where, 3], truth, [
				'The stones are dancers who would not stop on a holy day. No one counts them twice and gets the same number.',
				'The stones go down to the water to drink once in a hundred years. Whoever is there then finds what lies under them.'
			]);
		if (what === 1)
			tell(['mound', when, where, 4], `${builder} was buried here`, [
				`${builder} is not dead, but sleeps under the mound with a hundred riders, until the land needs them.`,
				`Under the mound lies ${builder} on a bed of gold. Whoever digs there goes home to find a hundred years gone.`
			]);
		if (what === 7 && !robbed)
			tell(['library', when, where, 3], truth, [
				`There is a book in the library of ${builder} that no one has finished. Each reader finds his own death on the last page he reads.`
			]);
		if (robbed && robbed <= year)
			tell(['ruin', when, where, 5], truth, [
				'Giants built these walls. No one else could lift such stones.',
				'The masons finished these walls in one night, and at dawn none of them cast a shadow.',
				'Whoever has a stone from these walls in his house hears hammers in the night, until he brings it back.'
			]);
	}
	for (const { name, reveres, cell: where, founded } of doc.faiths)
		tell(['faith', founded, where, 6], `people began to pray to ${REVERES[reveres]} near by`, [
			`${name} once walked here, with wet feet or dry, no one is sure, and asked the first person on the road for a name.`,
			`A mute shepherd spoke one word here, and the word was ${name}. He never spoke again, and did not have to.`
		]);
	for (const { cell: where, opened, closed, metal } of doc.mines)
		if (closed <= year - OLD && (metal === 2 || metal === 4))
			tell(
				['mine', closed, where, 5],
				`people gave up a mine of ${metal === 2 ? 'silver' : 'gems'} after ${number(closed - opened)} years`,
				[
					'Small grey people still dig under the hill. They closed the mine themselves, when someone down there whistled.',
					'The last miner dug too deep, and came out under another sky. He sends up a knock now and then, to say that he is well.'
				]
			);
	for (const { cell: where, silted } of doc.markets)
		if (silted)
			tell(['harbour', silted, where, 6], 'silt closed a harbour near by', [
				'Ships once came up to the doors here. Then a captain swore by the sea and lied, and it took its water away.',
				'The harbour was sold to a stranger for one night. He rolled it up and carried it off.'
			]);
	for (const realm of doc.realms) {
		const { name, rulers, founded, ended, fate, by } = realm;
		// Of the small ones no one remembers so much as the name.
		if (fate !== 1 || rulers.length < 20) continue;
		const last = rulers.at(-1)!.name;
		tell(
			['crown', ended, seatOf(realm, ended), 4],
			`${doc.realms[by].name} conquered ${name}, which had lasted ${count(ended - founded)} years`,
			[
				`${last} of ${name} threw the crown into a well before the enemy came. The water has tasted of iron since.`,
				`${last}, the last of ${name}, still asks travellers on the road how the war is going. Say that it is won, and go on.`,
				`A white horse runs here before bad news. It is looking for ${last}, who ruled ${name}.`
			]
		);
	}
	return found
		.sort((a, b) => b.weight - a.weight)
		.filter(({ kind }, k) => found.findIndex((other) => other.kind === kind) === k)
		.slice(0, most);
}
