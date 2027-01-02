import { describe, expect, it } from 'vitest';
import type { MapInfo } from '#lib/data/contract.ts';
import { BORDER, type Building } from '#lib/data/tiles.ts';
import {
	canopy,
	furlong,
	ground,
	plantTrees,
	Shape,
	TREE_STRIDE,
	type Ground
} from './vegetation.ts';

const map = { tileSize: 64 } as MapInfo;

/** A flat tile of 1 m pixels `metres` above the sea, `t` °C there, with the given rain (mm) and height above water. */
function flat(t: number, rain: number, metres = 100, hand = 255, size = map.tileSize) {
	const tile = {
		elevation: new Float32Array((size + 2 * BORDER) ** 2).fill(metres),
		depth: new Uint8Array(size * size),
		cover: new Uint8Array(size * size),
		rain: new Uint8Array(size * size).fill(rain / 16),
		hand: new Uint8Array(size * size).fill(hand),
		bank: new Uint8Array(size * size).fill(255),
		shadow: new Uint8Array(size * size),
		sky: new Uint8Array(size * size).fill(255),
		use: new Uint8Array(size * size),
		road: new Uint8Array(size * size).fill(255),
		ice: new Uint8Array(size * size),
		rank: new Uint8Array(size * size).fill(255),
		silt: new Uint8Array(size * size),
		brooks: [],
		buildings: [] as Building[]
	};
	const line = ((t + 6) / 6.5) * 1000 + metres; // the snowline that makes it t °C here (D-020)
	return { tile, snowline: [line, line] as [number, number] };
}

/** Everything planted on a flat tile; its trees alone, without the boulders. */
function planted({ tile, snowline }: ReturnType<typeof flat>, x0 = 0, seed = 7, kept = false) {
	const trees = plantTrees(tile, map, x0, 0, 1, snowline, seed, kept);
	return Array.from({ length: trees.length / TREE_STRIDE }, (_, i) =>
		trees.subarray(i * TREE_STRIDE, (i + 1) * TREE_STRIDE)
	);
}
const plant = (t: number, rain: number, metres?: number, hand?: number, seed = 7, x0 = 0) =>
	planted(flat(t, rain, metres, hand), x0, seed).filter((p) => p[4] !== Shape.boulder);

const at = (g: Partial<Ground>): Ground => ({
	...ground(),
	hand: Infinity,
	bank: Infinity,
	metres: 100,
	...g
});
const share = (trees: Float32Array[], shapes: number[]) =>
	trees.filter((t) => shapes.includes(t[4])).length / trees.length;

describe('canopy', () => {
	it('keeps off the rocks the waves wash, but not off a gentle bank or the top of a cliff', () => {
		const wood = { t: 10, rain: 1500 };
		expect(canopy(at({ ...wood, metres: 8, slope: 0.5 }))).toBe(0);
		expect(canopy(at({ ...wood, metres: 8, slope: 0.05 }))).toBeGreaterThan(0.9);
		expect(canopy(at({ ...wood, metres: 40, slope: 0.5 }))).toBeGreaterThan(0.9);
	});

	it('clears roads and fields, and leaves a village a few trees', () => {
		const forest = { t: 10, rain: 1500 };
		expect(canopy(at({ ...forest, road: 1 }))).toBe(0);
		expect(canopy(at({ ...forest, use: 0.7 }))).toBe(0);
		expect(canopy(at({ ...forest, use: 0.9 }))).toBeCloseTo(0.07);
	});

	it('closes in wet forest climates and opens towards grassland and desert', () => {
		expect(canopy(at({ t: 10, rain: 1500 }))).toBeGreaterThan(0.95);
		expect(canopy(at({ t: 10, rain: 600 }))).toBeLessThan(0.15);
		expect(canopy(at({ t: 25, rain: 300 }))).toBeLessThan(0.05);
	});

	it('grows nothing in water, in a river, above the treeline, under snow or on cliffs', () => {
		const forest = { t: 10, rain: 1500 };
		expect(canopy(at({ ...forest, water: 2 }))).toBe(0);
		expect(canopy(at({ ...forest, bank: 0.5 }))).toBe(0);
		expect(canopy(at({ t: 0.5, rain: 1500 }))).toBe(0);
		expect(canopy(at({ ...forest, snow: 1 }))).toBe(0);
		expect(canopy(at({ ...forest, slope: 2 }))).toBe(0);
	});

	it('lines dry country rivers with woods', () => {
		expect(canopy(at({ t: 12, rain: 400, bank: 3 }))).toBeGreaterThan(0.8);
		expect(canopy(at({ t: 12, rain: 400, hand: 1 }))).toBeGreaterThan(0.8);
	});
});

describe('plantTrees', () => {
	it('clears the trees where a building comes', () => {
		const wood = flat(10, 1500);
		const house = {
			x: 0.5,
			y: 0.5,
			width: 20,
			depth: 10,
			height: 5,
			kind: 1,
			look: 0,
			walls: 0,
			roof: 0,
			tint: [0, 0] as [number, number]
		};
		wood.tile.buildings = [{ ...house, way: [0, 1] }];
		const near = planted(wood).filter(([x, y]) => Math.abs(x - 32) < 5 && Math.abs(y - 32) < 10);
		expect(near.length).toBeGreaterThan(0);
		expect(near.every((t) => t[17] < 1)).toBe(true);
	});

	it('plants orchards that suit the climate, clear of the road', () => {
		const tree = {
			width: 3,
			depth: 3,
			height: 5,
			kind: 29,
			look: 0,
			walls: 0,
			roof: 0,
			tint: [0, 0] as [number, number]
		};
		const orchard = (t: number, rain: number, road = 255) => {
			const land = flat(t, rain);
			land.tile.use.fill(255);
			land.tile.road.fill(road);
			land.tile.buildings = [0.2, 0.5, 0.8].map((x) => ({ ...tree, x, y: 0.5, way: [1, 0] }));
			return planted(land).filter((p) => p[18] === -2);
		};
		expect(orchard(10, 900).map((p) => p[4])).toEqual(Array(3).fill(Shape.lobed));
		expect(orchard(16, 700).map((p) => p[4])).toEqual(Array(3).fill(Shape.lacy));
		expect(orchard(25, 200).map((p) => p[4])).toEqual(Array(3).fill(Shape.datePalm));
		expect(orchard(10, 900, 0)).toHaveLength(0);
	});

	it('leaves trees in the hedges between fields, and by the water', () => {
		const land = flat(10, 700);
		land.tile.use.fill(170);
		land.tile.rank.fill(9);
		const trees = Array.from({ length: 30 }, (_, k) => k).flatMap((k) =>
			planted(land, 64 * k).map((p) => ({ x: p[0] + 64 * k, y: p[1], shape: p[4], since: p[18] }))
		);
		const [bushes, hedged] = [true, false].map((low) =>
			trees.filter((t) => t.since === -2 && (t.shape === Shape.shrub) === low)
		);
		expect(bushes.length).toBeGreaterThan(5 * hedged.length);
		// To within the half pixel their spot is read by.
		const off = bushes
			.map(({ x, y }) => furlong(x, y))
			.filter((f) => f.edge > (f.hedged ? 2.5 : 0.7));
		expect(off).toEqual([]);
		expect(hedged.length).toBeGreaterThan(5);
		// But for one here and there, left for its shade.
		const lone = hedged.filter(({ x, y }) => !(furlong(x, y).hedged && furlong(x, y).edge < 3));
		expect(lone.length).toBeLessThan(0.1 * hedged.length + 2);
		// From further off the trees are all there is.
		const far = (k: number) =>
			planted(land, 64 * k, 7, true).filter((p) => p[4] !== Shape.shrub).length;
		expect(Array.from({ length: 30 }, (_, k) => far(k)).reduce((a, b) => a + b)).toBe(
			hedged.length
		);
		land.tile.bank.fill(50);
		expect(
			planted(land).filter((p) => p[17] === 2 && p[4] !== Shape.boulder).length
		).toBeGreaterThan(20);
	});

	it('coppices the woods of a village, leaving some tall, and no wild ones', () => {
		const coppiced = (rank: number) => {
			const wood = flat(10, 1500);
			wood.tile.rank.fill(rank);
			const sheds = planted(wood).filter((p) => p[4] !== Shape.boulder && p[15] > 0);
			return sheds.filter((p) => p[15] >= 2).length / sheds.length;
		};
		expect(coppiced(9)).toBeGreaterThan(0.8);
		expect(coppiced(9)).toBeLessThan(1);
		expect(coppiced(255)).toBe(0);
	});

	it('fills a closed forest with hundreds of different trees a hectare, shortest first', () => {
		const trees = plant(10, 1500);
		expect(trees.length / 0.4096).toBeGreaterThan(150); // per hectare
		expect(new Set(trees.map((t) => `${t[2].toFixed(3)} ${t[5].toFixed(4)}`)).size).toBe(
			trees.length
		);
		expect(trees.every((t, i) => i === 0 || t[3] >= trees[i - 1][3])).toBe(true);
	});

	it('grows tall conifers in the cold, palms on warm beaches and date palms at desert water', () => {
		const cold = plant(4, 1200);
		expect(share(cold, [Shape.conifer, Shape.pine])).toBeGreaterThan(0.6);
		expect(cold.filter((t) => t[4] === Shape.conifer && t[3] > 20).length).toBeGreaterThan(10);
		const beach = plant(26, 2000, 2);
		expect(beach.length).toBeGreaterThan(5);
		expect(share(beach, [Shape.palm])).toBe(1);
		expect(share(plant(26, 2000), [Shape.palm, Shape.datePalm])).toBeLessThan(0.5);
		expect(share(plant(26, 250, 100, 0), [Shape.datePalm])).toBeGreaterThan(0.3);
		expect(cold.some((t) => t[4] === Shape.palm || t[4] === Shape.datePalm)).toBe(false);
	});

	it('stops at the treeline, ~1,300 m below the snowline, with stunted trees just below it', () => {
		// t °C at 100 m: the snowline is (t + 6) / 6.5 km higher (D-020).
		expect(plant(0.9, 1500)).toHaveLength(0);
		const high = plant(2.5, 1500);
		const low = plant(8, 1500);
		expect(high.length).toBeGreaterThan(0);
		const tallest = (trees: Float32Array[]) => Math.max(...trees.map((t) => t[3]));
		expect(tallest(high)).toBeLessThan(0.6 * tallest(low));
	});

	it('lays boulders on scree, standing everything on the sloping ground', () => {
		const scree = flat(0.5, 800);
		const side = map.tileSize + 2 * BORDER;
		scree.tile.elevation.forEach((_, i, e) => (e[i] = 100 + 0.75 * ((i % side) - BORDER + 0.5))); // rising east
		const boulders = planted(scree).filter((p) => p[4] === Shape.boulder);
		expect(boulders.length).toBeGreaterThan(20);
		for (const [x, , size, , , , , , , , , , foot] of boulders) {
			expect(foot).toBeCloseTo(100 + 0.75 * x - 0.1 * size, 2);
		}
	});

	it('is the same for the same world and differs between worlds', () => {
		expect(plant(10, 1500)).toEqual(plant(10, 1500));
		expect(plant(10, 1500, 100, 255, 8)).not.toEqual(plant(10, 1500));
	});

	it('plants each lattice point on exactly one of two neighbouring tiles', () => {
		const pair = [
			...plant(10, 1500, 100, 255, 7, 0),
			...plant(10, 1500, 100, 255, 7, 64).map((t) => t.map((v, k) => (k === 0 ? v + 64 : v)))
		];
		const { tile, snowline } = flat(10, 1500, 100, 255, 128);
		const whole = plantTrees(tile, { ...map, tileSize: 128 }, 0, 0, 1, snowline, 7);
		const top: string[] = [];
		for (let i = 0; i < whole.length; i += TREE_STRIDE)
			if (whole[i + 1] < 64 && whole[i + 4] !== Shape.boulder)
				top.push(`${whole[i].toFixed(2)} ${whole[i + 1].toFixed(2)}`);
		expect(pair.map((t) => `${t[0].toFixed(2)} ${t[1].toFixed(2)}`).sort()).toEqual(top.sort());
	});
});
