import type { RealmInfo, WeddingInfo } from './contract.ts';

/** One of a ruling house: a ruler, or a child who never ruled but married into another house. */
export interface Member {
	/** Its number in the realm's line, or -1. */
	ruler: number;
	born: number;
	/** The realm they married into and when, for those who never ruled. */
	wed?: WeddingInfo;
	children: Member[];
	/** How many more children they had by then, and how many of all their children died before they were 15. */
	others: number;
	young: number;
}

/** A house that ruled: those of it whose parents never ruled there, each with all who came of them. */
export interface House {
	/** Its first ruler's number in the line. */
	first: number;
	members: Member[];
}

/** Grown, in years. */
export const GROWN = 15;

/** The houses that had ruled `realm` by `year`, the latest first; not those of a city or a temple, who are chosen. */
export function houses(
	{ rulers }: Pick<RealmInfo, 'rulers'>,
	weddings: WeddingInfo[],
	year: number
): House[] {
	const line = rulers.filter((r) => r.from <= year);
	const member = (ruler: number): Member => {
		const { born, children } = line[ruler];
		const heirs = line.flatMap((r, k) => (r.parent === ruler ? [k] : []));
		const brood = Array.from({ length: children.length / 2 }, (_, k) => ({
			born: born + children[2 * k],
			lived: children[2 * k + 1],
			wed: weddings.find((w) => w.ruler === ruler && w.child === k && w.year <= year)
		})).filter((c) => c.born <= year);
		const never = brood.filter((c) => !heirs.some((k) => line[k].born === c.born));
		const wed = never.filter((c) => c.wed);
		return {
			...{ ruler, born, others: never.length - wed.length },
			young: never.filter((c) => c.lived < GROWN && c.born + c.lived <= year).length,
			children: [
				...heirs.map(member),
				...wed.map((c) => ({
					ruler: -1,
					children: [],
					others: 0,
					young: 0,
					born: c.born,
					wed: c.wed
				}))
			].sort((a, b) => a.born - b.born)
		};
	};
	const out: House[] = [];
	line.forEach(({ kin, parent }, k) => {
		if (kin === 4) return;
		if (!kin) out.unshift({ first: k, members: [] });
		if (parent < 0) out[0].members.push(member(k));
	});
	return out;
}
