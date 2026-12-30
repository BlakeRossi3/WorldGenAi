import { describe, expect, it } from 'vitest';
import { column, march } from './army.ts';
import { CART, PACK, RIDER, SOLDIER } from './life.ts';

describe('march', () => {
	it("starts in the attacker's land, crosses the border and goes on as the war does", () => {
		const [ours, theirs] = [
			[0, 0, 10, 0, 20, 0],
			[30, 0, 40, 0, 50, 0]
		];
		const [early, late] = [march(ours, theirs, 0), march(ours, theirs, 1)];
		expect(early.from[0]).toBeLessThan(21);
		expect(early.to[0]).toBeGreaterThan(30);
		expect(late.to[0]).toBeGreaterThan(early.to[0]);
		expect(march(ours, theirs, 0, [45, 5]).to).toEqual([45, 5]);
	});
});

describe('column', () => {
	const kinds = (men: number, craft: number) => column(men, craft).map(([, , kind]) => kind);
	it('has riders in front, then those on foot, then carts, each as soon as there are any', () => {
		const late = kinds(200, 4);
		expect(late.indexOf(RIDER)).toBe(0);
		expect(late.lastIndexOf(RIDER)).toBeLessThan(late.indexOf(SOLDIER));
		expect(late.lastIndexOf(SOLDIER)).toBeLessThan(late.indexOf(CART));
		expect(late.filter((kind) => kind === RIDER || kind === SOLDIER)).toHaveLength(200);
		expect(new Set(kinds(60, 1))).toEqual(new Set([SOLDIER, PACK]));
	});
	it('gives nobody the same place as another', () => {
		const men = column(120, 4).filter(([, , kind]) => kind === SOLDIER);
		for (const [i, a] of men.entries())
			for (const b of men.slice(0, i))
				expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(0.5);
	});
});
