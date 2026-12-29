import { expect, it } from 'vitest';
import { besiegers, line, stance } from './battle.ts';
import { RIDER, WORKER } from './life.ts';

const sides = [false, true].map((loses) => ({ loses, men: line(300, 3, loses) }));

it('draws up two lines that meet but never pass through each other', () => {
	for (let t = 0; t < 115; t += 5)
		for (const { loses, men } of sides)
			for (const man of men) expect(stance(man, loses, t).back).toBeGreaterThan(0.5);
	expect(stance(sides[0].men[0], false, 0).back).toBeGreaterThan(40);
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

it('gives each stone thrower a crew', () => {
	const crews = (throwers: boolean) =>
		besiegers(100, throwers).filter(([, , kind]) => kind === WORKER).length;
	expect([crews(true), crews(false)]).toEqual([15, 0]);
});
