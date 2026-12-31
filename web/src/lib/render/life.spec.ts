import { describe, expect, it } from 'vitest';
import type { MapInfo } from '#lib/data/contract.ts';
import { BORDER, type Building } from '#lib/data/tiles.ts';
import {
	abroad,
	BOAT,
	DANCER,
	BUILDER,
	DIGGER,
	FELLER,
	MASON,
	GUARD,
	HERD,
	LIFE_STRIDE,
	populate,
	WALKER,
	WILD,
	WORKER
} from './life.ts';
import { SEASONS } from './seasons.ts';
import type { Shared } from './space.ts';

const SIZE = 256;
const map = { tileSize: SIZE } as MapInfo;

/** Who lives on flat grassland of 1 m pixels, over several tiles; `change` makes it something else. */
function living(change: (tile: ReturnType<typeof meadow>) => void) {
	const all: number[][] = [];
	for (let x = 0; x < 12; x++) {
		const tile = meadow();
		change(tile);
		const life = populate(tile, map, x * SIZE, 0, 1, [2500, 2500], 7, new Float32Array());
		for (let i = 0; i < life.length; i += LIFE_STRIDE)
			all.push([...life.subarray(i, i + LIFE_STRIDE)]);
	}
	return all;
}
const meadow = () => ({
	elevation: new Float32Array((SIZE + 2 * BORDER) ** 2).fill(100),
	depth: new Uint8Array(SIZE * SIZE),
	cover: new Uint8Array(SIZE * SIZE),
	rain: new Uint8Array(SIZE * SIZE).fill(500 / 16),
	hand: new Uint8Array(SIZE * SIZE).fill(255),
	bank: new Uint8Array(SIZE * SIZE).fill(255),
	shadow: new Uint8Array(SIZE * SIZE),
	sky: new Uint8Array(SIZE * SIZE).fill(255),
	use: new Uint8Array(SIZE * SIZE),
	road: new Uint8Array(SIZE * SIZE).fill(255),
	ice: new Uint8Array(SIZE * SIZE),
	rank: new Uint8Array(SIZE * SIZE).fill(255),
	silt: new Uint8Array(SIZE * SIZE),
	brooks: [],
	buildings: [] as Building[]
});
const kinds = (life: number[][]) => new Set(life.map((one) => one[6]));

describe('populate', () => {
	it('leaves empty land to wild herds, the same ones every time', () => {
		const life = living(() => {});
		expect(life.length).toBeGreaterThan(10);
		expect([...kinds(life)].every((kind) => kind >= WILD)).toBe(true);
		expect(living(() => {})).toEqual(life);
	});

	it('sends people along a road, and keeps them on it', () => {
		const life = living(({ road }) => {
			for (let i = 0; i < road.length; i++)
				road[i] = Math.min(255, 32 * Math.abs(Math.floor(i / SIZE) - 128));
		});
		const walkers = life.filter((one) => one[6] === WALKER);
		expect(walkers.length).toBeGreaterThan(0);
		for (const [, y0, , y1] of walkers)
			expect(Math.max(Math.abs(y0 - 128.5), Math.abs(y1 - 128.5))).toBeLessThan(2);
	});

	it('puts farmers and their herds on farmland, and nobody but boats on the water', () => {
		const farmed = kinds(
			living(({ use, rank }) => {
				use.fill(100);
				rank.fill(9);
			})
		);
		expect(farmed.has(WORKER)).toBe(true);
		expect([...farmed].some((kind) => kind >= HERD && kind < WILD)).toBe(true);
		expect([...farmed].some((kind) => kind >= WILD)).toBe(false);
		const sea = living(({ cover, depth }) => {
			cover.fill(1);
			depth.fill(40);
		});
		expect(kinds(sea)).toEqual(new Set([BOAT]));
	});
});

describe('abroad', () => {
	/** How many in a hundred of a kind are out. */
	const out = (kind: number, night: number, others = 0) => {
		const shared = {
			uNight: { value: night },
			uYear: { value: 9000 },
			uSeason: { value: SEASONS.summer },
			uHere: { value: [0, 0, 0, others] },
			uWalled: { value: 2 }
		} as unknown as Shared;
		return Array.from({ length: 1000 }, (_, k) => +abroad(kind, k / 1000, shared)).reduce(
			(sum, one) => sum + one / 10,
			0
		);
	};

	it('sends people home at night, and has few guards but in a siege', () => {
		expect(out(WORKER, 0)).toBeCloseTo(100);
		expect(out(WORKER, 1)).toBe(0);
		expect(out(DANCER, 0) !== out(DANCER, 1)).toBe(true);
		expect(out(HERD, 1)).toBeCloseTo(100);
		expect(out(GUARD, 0)).toBeCloseTo(10);
		expect(out(GUARD, 0, 2)).toBeCloseTo(100);
	});

	it('has a few trees felled at a time', () => {
		expect(out(FELLER, 0)).toBeGreaterThan(1);
		expect(out(FELLER, 0)).toBeLessThan(6);
	});

	it('has builders at a few houses, and masons and miners at work by day', () => {
		expect(out(BUILDER, 0)).toBeGreaterThan(1);
		expect(out(BUILDER, 0)).toBeLessThan(5);
		expect(out(MASON, 0)).toBeCloseTo(100);
		expect(out(DIGGER, 1)).toBe(0);
	});
});
