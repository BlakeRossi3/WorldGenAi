import { describe, expect, it } from 'vitest';
import type { HistoryDocument } from './contract.ts';
import { customsOf } from './customs.ts';

describe('customsOf', () => {
	// The first people live in a mild country; the others grew apart from it there, in the cold, and in a dry hot one.
	const folk = (cell: number, parent: number) => ({ cell, parent });
	const doc = {
		folks: [folk(0, -1), folk(1, 0), folk(2, 1), folk(3, 0)]
	} as unknown as HistoryDocument;
	const mesh = { temperature: [10, 10, 2, 22], rainfall: [800, 800, 600, 300] };
	const customs = doc.folks.map((_, k) => customsOf(doc, mesh, k));

	it('keeps one colour of the people it grew apart from, beside one of its own', () => {
		for (const [k, { parent }] of doc.folks.entries()) {
			expect(new Set(customs[k].dyes).size).toBe(2);
			if (parent >= 0) expect(customs[k].dyes[1]).toBe(customs[parent].dyes[0]);
		}
	});

	it('hands down patterns to some', () => {
		expect(customs[1].motif).toBe(customs[0].motif);
		expect(customs[2].motif).not.toBe(customs[1].motif);
	});

	it('dresses people for their country', () => {
		expect(customs.map((c) => c.dress)).toEqual([
			'wool tunics and cloaks',
			'wool tunics and cloaks',
			'fur coats and hoods',
			'loose robes and head cloths'
		]);
	});
});
