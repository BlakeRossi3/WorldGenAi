import { describe, expect, it } from 'vitest';
import type { MapInfo } from '#lib/data/contract.ts';
import { ramp, shadeTile, waterData } from './terrainShade.ts';
import { closeUpFade, tileZoom } from './TileLayer.ts';

const map = {
	width: 1600,
	height: 1000,
	seaLevel: 0.2,
	metresPerElevation: 5000,
	tileSize: 2,
	maxZoom: 13
} as MapInfo;

/** A 2×2 tile (4×4 with border) at one elevation and water depth, with the given cover and rain (mm). */
function flat(elevation: number, cover = [0, 0, 0, 0], depth = 0, rain = 1500) {
	return {
		elevation: new Float32Array(16).fill(elevation),
		depth: new Float32Array(16).fill(depth),
		cover: new Uint8Array(cover),
		rain: new Uint8Array(4).fill(rain / 16),
		hand: new Uint8Array(4).fill(255),
		bank: new Uint8Array(4).fill(255)
	};
}

describe('ramp', () => {
	it('blends linearly between stops and clamps at the ends', () => {
		const stops: [number, number][] = [
			[0, 0x000000],
			[10, 0x0a0a0a]
		];
		expect(ramp(stops, -5)).toBe(0);
		expect(ramp(stops, 5)).toBe(0x050505);
		expect(ramp(stops, 50)).toBe(0x0a0a0a);
	});
});

describe('shadeTile', () => {
	const below: [number, number] = [4500, 4500]; // a snowline above every peak, and warm lowlands
	const green = (e: number) => [...shadeTile(flat(e), map, 0, 0, 10, below).slice(0, 4)];

	it('colours lowland green, peaks white only above the snowline, and a sandy bed that darkens with depth', () => {
		const [r, g, b] = green(0.22);
		expect(g).toBeGreaterThan(r);
		expect(g).toBeGreaterThan(b);
		const peak = (snowline: number) =>
			Math.min(...shadeTile(flat(0.8), map, 0, 0, 10, [snowline, snowline]).slice(0, 3));
		expect(peak(2500)).toBeGreaterThan(200);
		expect(peak(4000)).toBeLessThan(180);
		const shallow = shadeTile(flat(0.199, [1, 1, 1, 1], 0.001), map, 0, 0, 10, below);
		const deep = shadeTile(flat(0.1, [1, 1, 1, 1], 0.1), map, 0, 0, 10, below);
		expect(shallow[0]).toBeGreaterThan(shallow[2]);
		expect(deep[0]).toBeLessThan(shallow[0] - 60);
	});

	it('lights slopes facing north-west and darkens those facing away', () => {
		// Elevation rising to the east: the slope faces west, towards the light.
		const tile = flat(0.3);
		for (let i = 0; i < 16; i++) tile.elevation[i] = 0.3 + (i % 4) * 0.001;
		const facing = shadeTile(tile, map, 0, 0, 10, below)[1];
		for (let i = 0; i < 16; i++) tile.elevation[i] = 0.3 - (i % 4) * 0.001;
		const away = shadeTile(tile, map, 0, 0, 10, below)[1];
		expect(facing).toBeGreaterThan(green(0.3)[1]);
		expect(away).toBeLessThan(green(0.3)[1]);
	});
});

describe('waterData', () => {
	it('marks ocean and lake apart and encodes depth finely in the shallows', () => {
		const tile = flat(0.1, [1, 2, 0, 1], 1 / 5000);
		const data = waterData(tile, map);
		expect([...data.slice(0, 4)]).toEqual([255, 0, Math.round(Math.sqrt(1 / 1250) * 255), 255]);
		expect([data[4], data[5]]).toEqual([0, 255]);
		expect([data[8], data[9]]).toEqual([0, 0]);
		// 1 m of water already takes 7 of 255 steps.
		expect(data[2]).toBe(7);
	});
});

describe('zoom', () => {
	it('picks the tile zoom whose pixels match the screen, within bounds', () => {
		expect(tileZoom({ ...map, tileSize: 256 }, 0.16)).toBe(0);
		expect(tileZoom({ ...map, tileSize: 256 }, 1)).toBe(3);
		expect(tileZoom({ ...map, tileSize: 256 }, 1e6)).toBe(13);
	});

	it('fades the close-up in between 400 and 200 metres per pixel', () => {
		expect(closeUpFade(800)).toBe(0);
		expect(closeUpFade(283)).toBeCloseTo(0.5, 2);
		expect(closeUpFade(10)).toBe(1);
	});
});
