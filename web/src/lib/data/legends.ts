import { count, dated, WORKS, type History } from './history.ts';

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

/**
 * What people tell in `cell` in `year` of what happened long ago near by, the greatest first (TIME-065). A tale lives as long as people
 * do there: where the land lay empty for a while since, no one knows it any more.
 */
export function legends(history: History, cell: number, year: number, most = 2): Legend[] {
	const { doc, mesh } = history;
	const found: (Legend & { weight: number; kind: string })[] = [];
	const tell = (
		when: number,
		where: number,
		weight: number,
		truth: string,
		...tales: string[]
	): void => {
		const far = Math.hypot(
			...[0, 1].map((k) => mesh.sites[2 * where + k] - mesh.sites[2 * cell + k])
		);
		if (when > year - OLD || far > NEAR || !history.lived(cell, when, year)) return;
		const tale = tales[(when + where) % tales.length];
		found.push({
			tale,
			truth: `In ${dated(history, when)} ${truth}`,
			weight: weight / (1 + far / 15),
			kind: tales[0]
		});
	};
	for (const { blow, year: when, cell: where, dead } of doc.disasters) {
		const lost = dead ? `: ${count(dead)} dead` : '';
		if (blow === 1)
			tell(
				...([when, where, 9, `a volcano erupted${lost}`] as const),
				'The mountain is the lid of a smith’s hearth. Once he struck too hard, and the sky burnt for a year.',
				'A giant sleeps under the mountain. When someone stole his ring, he turned over and buried three valleys.'
			);
		if (blow === 5)
			tell(
				...([when, where, 7, `a city was stormed and burnt${lost}`] as const),
				'The richest city in the world stood here. It turned a beggar away at the gate, and by morning it was ashes.',
				'Every house in the city had a golden roof. The sun grew jealous, and set them all alight.',
				'They say a child let the enemy in, for a promise of honey, and still knocks at doors on windy nights.',
				'The city never fell. Its gates sank into the ground, and on one night a year they open.'
			);
		if (blow === 0 && dead > 20_000)
			tell(
				...([when, where, 4, `a plague began${lost}`] as const),
				'A woman in grey went from house to house with a broom. Where she swept, no one was left.'
			);
	}
	for (const { cell: where, from, to, dead, homeless } of doc.lakes)
		if (homeless >= HAMLET && year < to)
			tell(
				...([
					from,
					where,
					12,
					`a landslide dammed the valley: ${count(homeless)} people lost their homes`
				] as const),
				history.craftAt(where, from) >= 3.5
					? 'A village lies under the lake. On still nights you can hear its bells.'
					: 'A village lies under the lake. On still nights you can hear its drums, and cattle lowing.'
			);
		else if (dead > 50)
			tell(
				...([to, where, 6, `a lake burst through its dam: ${count(dead)} dead`] as const),
				'A serpent lay across the valley and drank the river. When a shepherd killed it, all it had drunk came out at once.'
			);
	doc.wars.forEach((war) => {
		const [when, where, dead] = war.battle;
		if (!(dead > 1000)) return;
		const [won, lost] = history.victor(war).map((realm) => doc.realms[realm].name);
		tell(
			...([when, where, 5, `${won} defeated ${lost}: ${count(dead)} dead`] as const),
			`On the longest night the host of ${lost} still forms its ranks out there, and waits for its ruler.`,
			'So many fell that the river ran red for three days, and red flowers have grown there since.'
		);
	});
	for (const { what, year: when, cell: where, realm, ruler, robbed } of doc.monuments) {
		const builder = doc.realms[realm].rulers[ruler].name;
		const truth = `${builder} of ${doc.realms[realm].name} built ${WORKS[what]}`;
		if (what === 0)
			tell(
				...([when, where, 3, truth] as const),
				'The stones are dancers who would not stop on a holy day. No one counts them twice and gets the same number.'
			);
		if (what === 1)
			tell(
				...([when, where, 4, `${builder} was buried here`] as const),
				`${builder} is not dead, but sleeps under the mound with a hundred riders, until the land needs them.`,
				`Under the mound lies ${builder} on a bed of gold. Whoever digs there goes home to find a hundred years gone.`
			);
		if (robbed && robbed <= year)
			tell(
				...([when, where, 5, truth] as const),
				'Giants built these walls. No one else could lift such stones.',
				'The masons finished these walls in one night, and at dawn none of them cast a shadow.'
			);
	}
	return found
		.sort((a, b) => b.weight - a.weight)
		.filter(({ kind }, k) => found.findIndex((other) => other.kind === kind) === k)
		.slice(0, most);
}
