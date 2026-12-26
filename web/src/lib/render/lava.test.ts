import { describe, expect, it } from 'vitest';
import { lavaMap } from './lava.ts';

describe('lavaMap', () => {
	// Flows due east and west that run, and one due south that has cooled; 1 unit = 1000 m.
	const line = (dx: number, dy: number) =>
		Array.from({ length: 80 }, (_, i) => [
			5 + dx * (0.6 + 0.04 * i),
			5 + dy * (0.6 + 0.04 * i)
		]).flat();
	const map = lavaMap([line(1, 0), line(-1, 0), line(0, 1)], 5, 5, 1000);
	const { data, width } = map.image as unknown as { data: Float32Array; width: number };
	const at = (east: number, south: number) => {
		const [i, j] = [east, south].map((m) => Math.floor(((m + 5500) / 11000) * width));
		return [...data.slice(4 * (j * width + i), 4 * (j * width + i) + 4)];
	};

	it('tells how far off a running flow lies and how far down it is', () => {
		const [near, , share, cold] = at(2000, 0);
		expect(near).toBeLessThan(30);
		expect(share).toBeCloseTo(1400 / 3160, 1);
		expect(cold).toBe(1000);
		expect(at(2000, 200)[0]).toBeGreaterThan(170);
		expect(Math.sign(at(2000, 100)[1])).toBe(-Math.sign(at(2000, -100)[1]));
	});

	it('ends the second flow sooner, and marks the cold one', () => {
		expect(at(-1500, 0)[0]).toBeLessThan(30);
		expect(at(-3500, 0)[0]).toBe(1000);
		expect(at(0, 2000)[3]).toBeLessThan(-50);
		expect(at(0, 2000)[0]).toBe(1000);
	});
});
