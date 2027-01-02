import type { HistoryDocument, RealmInfo } from './contract.ts';
import { REALMS } from '#lib/render/palette.ts';

/** A realm's coat of arms (D-085): a field, parted in one of six ways, and a sign on it in gold or silver. */
export interface Arms {
	field: number;
	other: number;
	parted: number;
	metal: number;
	sign: string;
	/** The arms of a realm it inherited, which it bears in two quarters. */
	joined?: Arms;
}

/** From this craft on people bear arms on shields; before it, a sign alone. */
export const SHIELDS = 3.5;
/** The shield, and the ways it is parted (none first), in a box 24 wide and 28 high. */
export const SHIELD = 'M1 1H23V14C23 21 12 27 12 27S1 21 1 14Z';
export const PARTINGS = [
	'',
	'M12 0H24V28H12Z',
	'M0 13H24V28H0Z',
	'M0 3L22 28H0Z',
	'M0 0H24V6.5H0Z',
	'M5 0H9.7V28H5ZM14.3 0H19V28H14.300Z'
];
const [GOLD, SILVER] = [0xe3c069, 0xece6d6];
/** The hues gold does not show on. */
const PALE = [2, 8];

const star = (points: number, inner: number) =>
	`M${Array.from({ length: 2 * points }, (_, k) => {
		const [r, a] = [k % 2 ? inner : 8, (Math.PI * k) / points];
		return `${(12 + r * Math.sin(a)).toFixed(1)} ${(12 - r * Math.cos(a)).toFixed(1)}`;
	}).join('L')}Z`;
const disc = (x: number, y: number) => `M${x - 3} ${y}a3 3 0 0 1 6 0a3 3 0 0 1-6 0Z`;
const waves = [6, 11, 16].map(
	(y) => `M4 ${y}q2-2.500 4 0t4 0t4 0t4 0v2.200q-2 2.500-4 0t-4 0t-4 0t-4 0Z`
);
/** Signs, in a box 24 wide and high, by name. */
export const SIGNS: Record<string, string> = {
	'a sheaf':
		'M12 4c2.200 2 2.200 5 0 7.500c-2.200-2.500-2.200-5.500 0-7.500ZM7 5.500c3 1 3.800 3.500 3.500 6.500C7.500 11 6.500 8.500 7 5.500ZM17 5.500c-3 1-3.800 3.500-3.500 6.500C16.500 11 17.500 8.500 17 5.500ZM8.500 12.500h7v1.800h-7ZM10 15h4l2.500 5.500h-9Z',
	'a horse':
		'M8.500 20.500h9c.600-4.500-.500-8-1-10c-.700-2.700-2.300-4.700-5-5.700L10.500 3l-1 2.500c-2.200 1-4 3.800-5 7l1.700 1.700l2.300-1l2.300-1.200c0 2.700-2.300 4.500-2.300 8.500Z',
	'a ship':
		'M4 15h16c-1 3.500-3.500 5-6 5h-4c-2.500 0-5-1.500-6-5ZM11.300 3.500h1.400V14h-1.400ZM13.700 5c3.500 2.200 4.200 5.500 3.600 8.500h-3.600ZM10.300 6v7.500H5.700C6.200 10.500 8 7.600 10.300 6Z',
	'a tree':
		'M12 3a4.500 4.500 0 0 1 4.500 4.500a4 4 0 0 1-1 7.500h-2.300v6h-2.400v-6H8.500a4 4 0 0 1-1-7.500A4.500 4.500 0 0 1 12 3Z',
	'an axe':
		'M10.500 3.500h2v17h-2ZM13.500 4.500c3.500 0 5.500 1.500 6.500 4.500c-1 3-3 4.500-6.500 4.500Z',
	'a hammer': 'M6 4.500h12v5h-4.800v11h-2.400v-11H6Z',
	'three coins': disc(7.5, 8) + disc(16.5, 8) + disc(12, 16),
	'a sword': 'M12 3l1.300 2v9h3.200v1.800h-3.200v3a1.300 1.300 0 1 1-2.600 0v-3H7.500V14h3.200V5Z',
	'a book':
		'M4 6c3.500-1 6-1 8 .800c2-1.800 4.500-1.800 8-.800v11.500c-3.500-1-6-1-8 .800c-2-1.800-4.500-1.800-8-.800Z',
	'a crown': 'M4.500 18V7l4 4L12 5l3.500 6l4-4v11Z',
	scales:
		'M11.200 4h1.600v2.200h5.400l2.600 6.800h-6l2.300-4.800h-4.300V18h3v1.800H8.200V18h3V8.200H6.900L9.200 13h-6l2.600-6.800h5.400Z',
	waves: waves.join(''),
	'a river': 'M4 17q3-9 8-6t8-6v4.500q-3 9-8 6t-8 6Z',
	'three peaks': 'M2.500 19L8 9l2.300 3.700L13.500 6l3 5l1.500-2l4 10Z',
	'a flame':
		'M12.500 3c1 3.500 5.500 6 5.500 11a6 6 0 0 1-12 0c0-2.500 1.200-4 2.300-6c.600 1.800 1.200 2.500 2.300 3c-.500-3.500 0-5.500 1.900-8Z',
	'a sun': star(12, 4.5),
	'a star': star(5, 3.3)
};
/** What a realm is known for, and what a faith reveres, as signs. */
const KNOWN = [
	'a sheaf',
	'a horse',
	'a ship',
	'a tree',
	'an axe',
	'a hammer',
	'three coins',
	'a sword',
	'a book',
	'a star',
	'scales'
];
export const HOLY = [
	'waves',
	'a river',
	'three peaks',
	'a flame',
	'a tree',
	'a sun',
	'a star',
	'a crown'
];

/** The arms of `realm` in `year`, each realm in the colour the map gives it (`hues`). */
export function armsOf(
	doc: Pick<HistoryDocument, 'realms' | 'faiths'>,
	hues: number[],
	realm: number,
	year: number
): Arms {
	// One that broke away keeps the arms it had, in other colours, unless it left over its faith, its tongue or a conquest.
	let root = realm;
	const own = (r: RealmInfo) => r.parent < 0 || [4, 9, 12].includes(r.reason);
	while (!own(doc.realms[root])) root = doc.realms[root].parent;
	const { renown, seat, rulers } = doc.realms[root];
	const faith = doc.faiths[rulers[0].faith];
	const other = (hues[realm] + 4 + (realm % 5)) % REALMS.length;
	const heir = doc.realms.findIndex((r) => r.by === realm && r.fate === 3 && r.ended <= year);
	return {
		field: REALMS[hues[realm]],
		other: REALMS[other],
		parted: (seat + root) % PARTINGS.length,
		metal: root % 3 && !PALE.includes(hues[realm]) && !PALE.includes(other) ? GOLD : SILVER,
		sign: faith && seat % 2 ? HOLY[faith.reveres] : KNOWN[renown],
		...(heir >= 0 && {
			joined: { ...armsOf(doc, hues, heir, 0), joined: undefined }
		})
	};
}

/** A colour as CSS writes it. */
export const css = (colour: number) => `#${colour.toString(16).padStart(6, '0')}`;

/** What to fill to draw them within the shield: a path, its colour, and where its box stands and how large it is. */
export type Layer = [path: string, colour: number, x: number, y: number, size: number];

export function layers({ joined, ...own }: Arms): Layer[] {
	// The sign may stand `inward` of the middle, where the shield narrows.
	const plain = (
		{ field, other, parted, metal, sign }: Arms,
		x: number,
		y: number,
		size: number,
		inward = 0
	) =>
		[
			['M0 0H24V28H0Z', field, x, y, size],
			[PARTINGS[parted], other, x, y, size],
			[SIGNS[sign], metal, x + 2.4 * size + inward, y + 2.2 * size, 0.8 * size]
		] as Layer[];
	if (!joined) return plain(own, 0, 0, 1);
	const quarters: [Arms, number, number, number][] = [
		[own, 0, 0, 0],
		[joined, 12, 0, 0],
		[joined, 0, 13, 1.7],
		[own, 12, 13, -1.7]
	];
	return quarters.flatMap(([arms, x, y, inward]) => plain(arms, x, y, 0.5, inward));
}
