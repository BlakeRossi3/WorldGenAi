import { describe, expect, it } from 'vitest';
import type { History } from './history.ts';
import { lands } from './lands.ts';

describe('lands', () => {
	// The first of three realms loses half its land to the third, which breaks away, and the second stays small.
	const realms = [
		{ founded: 100, parent: -1 },
		{ founded: 100, parent: -1 },
		{ founded: 150, parent: 0 }
	];
	const held = [
		[4, 4, 2],
		[1, 1, 1],
		[0, 2, 4]
	];
	const history = {
		doc: { realms, years: 200, step: 10 },
		mesh: { water: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1] },
		held: () => Int32Array.from(held.flatMap((row) => [...row, 0]))
	} as unknown as History;

	it('stacks the land of each realm, one that broke away beside the one it left', () => {
		const { years, bands } = lands(history, 2);
		expect(years).toEqual([100, 150, 200]);
		expect(bands.map((b) => b.realm)).toEqual([0, 2, 1]);
		expect(bands[1]).toMatchObject({ most: 0.5, peak: 2, low: [0.5, 0.5, 0.25] });
		expect(bands[2].high).toEqual([0.625, 0.875, 0.875]);
	});
});
