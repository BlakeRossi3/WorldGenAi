import { describe, expect, it } from 'vitest';
import type { MapInfo } from '#lib/data/contract.ts';
import { ramp, shadeTile } from './terrainShade.ts';
import { closeUpFade, tileZoom } from './TileLayer.ts';

const map = {
	width: 1600,
	height: 1000,
	seaLevel: 0.2,
	metresPerElevation: 5000,
	tileSize: 2,
	maxZoom: 13
} as MapInfo;

/** A 2×2 tile (4×4 with border) at one elevation, with the given cover. */
function flat(elevation: number, cover = [0, 0, 0, 0]) {
	return { elevation: new Float32Array(16).fill(elevation), cover: new Uint8Array(cover) };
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
	const green = (e: number) => [...shadeTile(flat(e), map, 10).slice(0, 4)];

	it('colours lowland green, high peaks near white, and deep sea dark blue', () => {
		const [r, g, b] = green(0.22);
		expect(g).toBeGreaterThan(r);
		expect(g).toBeGreaterThan(b);
		expect(Math.min(...green(0.9).slice(0, 3))).toBeGreaterThan(200);
		const [sr, , sb] = shadeTile(flat(0.1, [1, 1, 1, 1]), map, 10);
		expect(sb).toBeGreaterThan(sr);
	});

	it('foams water next to land', () => {
		const open = shadeTile(flat(0.1, [1, 1, 1, 1]), map, 10)[0];
		const shore = shadeTile(flat(0.1, [1, 0, 1, 1]), map, 10)[0];
		expect(shore).toBeGreaterThan(open + 40);
	});

	it('lights slopes facing north-west and darkens those facing away', () => {
		// Elevation rising to the east: the slope faces west, towards the light.
		const tile = flat(0.3);
		for (let i = 0; i < 16; i++) tile.elevation[i] = 0.3 + (i % 4) * 0.001;
		const facing = shadeTile(tile, map, 10)[1];
		for (let i = 0; i < 16; i++) tile.elevation[i] = 0.3 - (i % 4) * 0.001;
		const away = shadeTile(tile, map, 10)[1];
		expect(facing).toBeGreaterThan(green(0.3)[1]);
		expect(away).toBeLessThan(green(0.3)[1]);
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
