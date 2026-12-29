import { expect, it } from 'vitest';
import { landed, ways } from './trade.ts';

it('joins stretches into ways that run on straight and use each stretch once', () => {
	// Five places in a row, and a side road from the third.
	const at = (c: number): [number, number] => (c < 5 ? [c, 0] : [2, c - 4]);
	const out = ways([1, 2, 0, 1, 2, 5, 3, 4, 2, 3, 5, 6], at);
	const sorted = out.map((way) => (way[0] > way[way.length - 1] ? way.toReversed() : way));
	expect(sorted.sort((a, b) => b.length - a.length)).toEqual([
		[0, 1, 2, 3, 4],
		[2, 5, 6]
	]);
});

it('leaves out lanes that end at sea, however long, and keeps those that reach a shore', () => {
	// 1 to 5 by sea, and a branch 3, 6, 7 that ends out there.
	const sea = (c: number) => ![1, 5].includes(c);
	expect(landed([1, 2, 2, 3, 3, 4, 4, 5, 3, 6, 6, 7], sea)).toEqual([1, 2, 2, 3, 3, 4, 4, 5]);
});
