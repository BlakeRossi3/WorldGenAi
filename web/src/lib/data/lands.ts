import type { History } from './history.ts';

/** The land a realm held through the years. */
export interface Band {
	realm: number;
	/** The share of all land that lies below its band, and with it, in each of `years`. */
	low: number[];
	high: number[];
	/** The most it ever held, and in which of `years`. */
	most: number;
	peak: number;
}

/** The land of the realms, stacked: one that breaks away lies beside the one it left. `years` run from the first realm to the end. */
export function lands(history: History, steps: number): { years: number[]; bands: Band[] } {
	const { realms, years: last, step } = history.doc;
	const first = Math.min(last, ...realms.map((r) => r.founded));
	const years = Array.from(
		{ length: steps + 1 },
		(_, i) => Math.round((first + ((last - first) * i) / steps) / step) * step
	);
	const held = history.held(years);
	const land = history.mesh.water.filter((w) => !w).length;
	const young: number[][] = realms.map(() => []);
	realms.forEach((r, id) => r.parent >= 0 && young[r.parent].unshift(id));

	const below = new Array<number>(years.length).fill(0);
	const bands: Band[] = [];
	const lay = (realm: number) => {
		const low = [...below];
		years.forEach((_, i) => (below[i] += held[realm * (years.length + 1) + i] / land));
		const high = [...below];
		const wide = high.map((h, i) => h - low[i]);
		const most = Math.max(...wide);
		bands.push({ realm, low, high, most, peak: wide.indexOf(most) });
		young[realm].forEach(lay);
	};
	realms.forEach((r, id) => r.parent < 0 && lay(id));
	return { years, bands };
}
