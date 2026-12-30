import type { HistoryDocument } from './contract.ts';

/** How a people dresses and what it makes (TIME-066): what its first country gave it, and what it kept of the people it grew apart from. */
export interface Customs {
	/** Its two colours, and their names. */
	dyes: [number, number];
	colours: [string, string];
	/** Its pattern: a place in MOTIFS. */
	motif: number;
	/** The colour of its clay. */
	clay: number;
	clayed: string;
	/** What people wear. */
	dress: string;
	/** The shape of its pots: a place in POTS. */
	pot: number;
}

/** Patterns for cloth and pots: a name, and strokes in a box 8 wide and high that repeats. */
export const MOTIFS: [name: string, strokes: string][] = [
	['stripes', 'M0 2H8M0 6H8'],
	['zigzags', 'M0 6L4 2L8 6'],
	['diamonds', 'M4 1L7 4L4 7L1 4Z'],
	['waves', 'M0 4q2-4 4 0t4 0'],
	['rings', 'M1.500 4a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0'],
	['meanders', 'M0 7H1V1H7V5H3.500V3.500M7 7H8'],
	['crosses', 'M4 1V7M1 4H7'],
	['triangles', 'M0 7L4 1L8 7Z']
];
/** Pots in a box 32 wide and 40 high: a jar, a round one to hang over a fire, one with a foot and handles, a tall one for ships. */
export const POTS = [
	'M11 3H21L20 8Q29 13 27 24Q26 33 21 37H11Q6 33 5 24Q3 13 12 8Z',
	'M10 7H22L21 11Q30 16 29 25Q26 37 16 37Q6 37 3 25Q2 16 11 11Z',
	'M12 3H20V9Q28 13 27 21Q25 30 18 33L21 37H11L14 33Q7 30 5 21Q4 13 12 9ZM12 5Q3 5 6 15L8 13Q7 8 12 8ZM20 5Q29 5 26 15L24 13Q25 8 20 8Z',
	'M13 2H19V8Q26 11 25 20Q23 32 16 39Q9 32 7 20Q6 11 13 8Z'
];

/** What dyes a country grows, by how warm it is. */
const DYES: [name: string, colour: number][][] = [
	[
		['brown', 0x5f4632],
		['purple', 0x6d4a66], // from lichens
		['yellow', 0xa08a45]
	],
	[
		['red', 0x85352a], // madder
		['blue', 0x3d566f], // woad
		['yellow', 0xa88a3c], // weld
		['green', 0x55693c]
	],
	[
		['crimson', 0x8e2438], // from insects on oaks
		['deep blue', 0x2c3e6b], // indigo
		['saffron', 0xc58a2a],
		['rust', 0x9a4a26]
	]
];

/** Pots of a dry country, of a cold one, fired in smoke, and of any other. */
const CLAYS: [name: string, colour: number][] = [
	['pale', 0xc9a877],
	['black', 0x4b413b],
	['red', 0xa5583c]
];

/** The customs of a people, by its place in the history's list. */
export function customsOf(
	{ folks }: Pick<HistoryDocument, 'folks'>,
	mesh: { temperature: number[]; rainfall: number[] },
	folk: number
): Customs {
	const { cell, parent } = folks[folk];
	const [celsius, rain] = [mesh.temperature[cell], mesh.rainfall[cell]];
	const pool = DYES[celsius < 5 ? 0 : celsius < 14 ? 1 : 2];
	const old = parent < 0 ? undefined : customsOf({ folks }, mesh, parent);
	const own = pool.filter(([name]) => name !== old?.colours[0]);
	const [first, colour] = own[cell % own.length];
	const [second, other] = pool.filter(([name]) => name !== first)[folk % (pool.length - 1)];
	const [clayed, clay] = CLAYS[rain < 500 ? 0 : celsius < 9 ? 1 : 2];
	return {
		dyes: [colour, old?.dyes[0] ?? other],
		colours: [first, old?.colours[0] ?? second],
		motif: old && folk % 2 ? old.motif : cell % MOTIFS.length,
		pot: old && folk % 3 ? old.pot : cell % POTS.length,
		clay,
		clayed,
		dress:
			celsius < 3
				? 'fur coats and hoods'
				: celsius < 9
					? 'long wool coats and trousers'
					: celsius < 15
						? 'wool tunics and cloaks'
						: rain < 600
							? 'loose robes and head cloths'
							: 'light wrapped cloths'
	};
}
