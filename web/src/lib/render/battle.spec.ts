import { expect, it } from 'vitest';
import { arrow, besiegers, line, stance } from './battle.ts';
import { RIDER, WORKER } from './life.ts';

const sides = [false, true].map((loses) => ({ loses, men: line(300, 3, loses) }));

it('draws up two lines that meet but never pass through each other', () => {
	for (let t = 0; t < 85; t += 5)
		for (const { loses, men } of sides)
			for (const man of men) expect(stance(man, loses, t).back).toBeGreaterThan(0.5);
	expect(stance(sides[0].men[0], false, 0).back).toBeGreaterThan(20);
	expect(sides[0].men.some(({ kind }) => kind === RIDER)).toBe(true);
	expect(line(300, 1, false).some(({ kind }) => kind === RIDER)).toBe(false);
});

it('ends with one side running, more of theirs dead, and the dead where they fell', () => {
	const [won, lost] = sides.map(({ loses, men }) => men.map((man) => stance(man, loses, 600)));
	const dead = (side: typeof won) => side.filter(({ fallen }) => fallen === 1).length;
	expect(dead(won)).toBeGreaterThan(0);
	expect(dead(lost)).toBeGreaterThan(2 * dead(won));
	for (const { fallen, back, runs } of lost) {
		expect(runs).toBe(!fallen);
		if (fallen) expect(back).toBeLessThan(10);
		else expect(back).toBeGreaterThan(500);
	}
	expect(won.some(({ runs, fights }) => runs || fights)).toBe(false);
});

it('is a fight of man against man, soon after the lines draw up', () => {
	const fronts = (t: number) =>
		sides.map(({ loses, men }) =>
			men.map((man) => ({ ...man, ...stance(man, loses, t) })).filter(({ fights }) => fights)
		);
	expect(fronts(16)[0].length).toBeGreaterThan(50);
	for (let t = 20; t < 80; t += 0.7) {
		const [won, lost] = fronts(t);
		const striking = new Set(won.filter(({ blow }) => blow > 0).map(({ pair }) => pair));
		expect(striking.size).toBeGreaterThan(5);
		// Whoever stands against a man who strikes covers himself, or strikes when the other is done.
		for (const { pair, blow } of lost) expect(blow > 0 && striking.has(pair)).toBe(false);
	}
	// Men fall when the man against them strikes.
	const [won, lost] = sides;
	const slain = lost.men.filter(({ falls }) => falls < 85);
	const by = ({ pair, falls }: (typeof slain)[0]) =>
		won.men.filter((man) => man.pair === pair && stance(man, false, falls).blow > 0.5).length;
	expect(slain.filter((man) => by(man) > 0).length).toBeGreaterThan(0.6 * slain.length);
});

it('lets arrows rise and come down among the others', () => {
	const flight = Array.from({ length: 80 }, (_, k) => arrow(3, false, 60, k / 8)).filter(Boolean);
	expect(Math.max(...flight.map((at) => at![2]))).toBeGreaterThan(8);
	expect(flight.some((at) => at![0] < -8 && at![2] < 0.3 && at![3] < 0)).toBe(true);
});

it('gives each stone thrower a crew', () => {
	const crews = (throwers: boolean) =>
		besiegers(100, throwers).filter(([, , kind]) => kind === WORKER).length;
	expect([crews(true), crews(false)]).toEqual([15, 0]);
});
