import type { MapInfo } from '#lib/data/contract.ts';
import type { TerrainTile } from '#lib/data/tiles.ts';

type Ramp = [number, number][]; // [metres, 0xRRGGBB], ascending

// Realistic colours for close zoom (D-017): lowland green to bare rock; snow lies above the world's snowline. Under water this is the bed, which the
// water shader looks through (water.ts): sand in the shallows, then silt, darker with depth.
const land: Ramp = [
	[0, 0x6b8f47],
	[400, 0x7c9651],
	[1000, 0x8c8a5c],
	[1800, 0x877862],
	[2600, 0x8d8983],
	[3300, 0xaaa7a2]
];
const snow = 0xf1f3f5;
const seabed: Ramp = [
	[0, 0xd9c9a0],
	[8, 0xc8b68c],
	[40, 0x9a9474],
	[200, 0x5f6656]
];
const lakebed = 0x7d7458;
const sand = 0xd6c79c;
const rock = 0x8a8580;

/** Pure-ish ramp lookup with linear blending between stops. */
export function ramp(stops: Ramp, value: number): number {
	if (value <= stops[0][0]) return stops[0][1];
	for (let i = 1; i < stops.length; i++) {
		if (value <= stops[i][0])
			return mix(
				stops[i - 1][1],
				stops[i][1],
				(value - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0])
			);
	}
	return stops[stops.length - 1][1];
}

const clamp = (t: number) => Math.min(1, Math.max(0, t));

function mix(a: number, b: number, t: number): number {
	const ch = (shift: number) =>
		Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
	return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * Colours a tile as RGBA pixels: elevation colours, rock on steep slopes, snow above the snowline (which runs linearly
 * from `snowline[0]` at the tile's top to `snowline[1]` at its bottom, in metres; up to 500 m lower on shaded north faces)
 * except on cliffs, sand at the
 * shoreline, the bed under water, all hillshaded from the north-west. Relief is exaggerated when zoomed out so
 * mountains still read.
 */
export function shadeTile(
	tile: TerrainTile,
	map: MapInfo,
	metresPerPixel: number,
	snowline: [number, number]
): Uint8ClampedArray {
	const size = map.tileSize;
	const n = size + 2;
	const e = tile.elevation;
	const toMetres = (v: number) => (v - map.seaLevel) * map.metresPerElevation;
	const exaggeration = Math.min(30, Math.max(1, metresPerPixel / 60));
	const k = (map.metresPerElevation * exaggeration) / (2 * metresPerPixel);
	const [lx, ly, lz] = [-0.5, -0.5, 0.707]; // towards the light: north-west, 45° up
	const out = new Uint8ClampedArray(size * size * 4);
	for (let j = 0; j < size; j++) {
		const line = snowline[0] + ((snowline[1] - snowline[0]) * (j + 0.5)) / size;
		for (let i = 0; i < size; i++) {
			const c = (j + 1) * n + i + 1;
			const metres = toMetres(e[c]);
			const water = tile.cover[j * size + i];
			const dx = (e[c + 1] - e[c - 1]) * k;
			const dy = (e[c + n] - e[c - n]) * k;
			const slope = Math.hypot(dx, dy) / exaggeration;
			const colour =
				water === 1
					? ramp(seabed, tile.depth[c] * map.metresPerElevation)
					: water === 2
						? lakebed
						: metres < 4
							? sand
							: mix(
									mix(ramp(land, metres), rock, clamp((slope - 0.6) / 0.6)),
									snow,
									clamp((metres - line + 150 + 500 * clamp(dy / exaggeration)) / 300) *
										(1 - clamp((slope - 0.9) / 0.5))
								);
			const light = 0.35 + 0.85 * Math.max(0, (-dx * lx - dy * ly + lz) / Math.hypot(dx, dy, 1));
			const o = (j * size + i) * 4;
			out[o] = ((colour >> 16) & 255) * light;
			out[o + 1] = ((colour >> 8) & 255) * light;
			out[o + 2] = (colour & 255) * light;
			out[o + 3] = 255;
		}
	}
	return out;
}

/**
 * The water texture the shader reads, RGBA per interior pixel: r ocean, g lake (255 or 0, so filtering gives smooth
 * shores), b √(depth / 1,250 m) (fine steps in the shallows, where foam and the bed show).
 */
export function waterData(tile: TerrainTile, map: MapInfo): Uint8ClampedArray {
	const size = map.tileSize;
	const out = new Uint8ClampedArray(size * size * 4);
	for (let j = 0; j < size; j++) {
		for (let i = 0; i < size; i++) {
			const p = j * size + i;
			const depth = tile.depth[(j + 1) * (size + 2) + i + 1] * map.metresPerElevation;
			out[p * 4] = tile.cover[p] === 1 ? 255 : 0;
			out[p * 4 + 1] = tile.cover[p] === 2 ? 255 : 0;
			out[p * 4 + 2] = Math.round(Math.sqrt(Math.min(depth, 1250) / 1250) * 255);
			out[p * 4 + 3] = 255;
		}
	}
	return out;
}
