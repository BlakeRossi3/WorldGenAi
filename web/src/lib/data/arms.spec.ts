import { describe, expect, it } from 'vitest';
import { armsOf, layers, PARTINGS } from './arms.ts';
import type { HistoryDocument } from './contract.ts';

describe('armsOf', () => {
	const realm = (
		parent: number,
		reason: number,
		renown: number,
		fate = 0,
		by = -1,
		ended = 500
	) => ({
		...{ parent, reason, renown, fate, by, ended, seat: 2, rulers: [{ faith: -1 }] }
	});
	// The second broke away over misrule, the third over its faith; the second inherits the fourth in 300.
	const doc = {
		faiths: [],
		realms: [realm(-1, 0, 1), realm(0, 10, 3), realm(0, 4, 3), realm(-1, 0, 8, 3, 1, 300)]
	} as unknown as HistoryDocument;
	const arms = (k: number, year = 200) => armsOf(doc, [0, 1, 2, 3], k, year);

	it('keeps the sign of the realm it broke away from, in other colours, but not over a faith', () => {
		expect(arms(1).sign).toBe(arms(0).sign);
		expect(arms(1).parted).toBe(arms(0).parted);
		expect(arms(1).field).not.toBe(arms(0).field);
		expect(arms(2).sign).not.toBe(arms(0).sign);
	});

	it('quarters the arms of a realm it inherited, from then on', () => {
		expect(arms(1).joined).toBeUndefined();
		expect(arms(1, 300).joined!.sign).toBe(arms(3).sign);
		expect(layers(arms(1, 300)).length).toBe(4 * layers(arms(1)).length);
	});

	it('parts no field in its own colour', () => {
		for (let hue = 0; hue < 13; hue++)
			for (let k = 0; k < PARTINGS.length; k++) {
				const { field, other } = armsOf(doc, [hue, hue, hue, hue], k % 4, 200);
				expect(other).not.toBe(field);
			}
	});
});
