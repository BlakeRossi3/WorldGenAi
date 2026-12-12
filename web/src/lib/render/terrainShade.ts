import type { MapInfo } from '#lib/data/contract.ts';
import type { TerrainTile } from '#lib/data/tiles.ts';

type Ramp = [number, number][]; // [metres, 0xRRGGBB], ascending

// Realistic colours for close zoom (D-017): lowland green to rock to snow, sea by depth.
const land: Ramp = [
	[0, 0x6b8f47],
	[400, 0x7c9651],
	[1000, 0x8c8a5c],
	[1800, 0x877862],
	[2600, 0x8d8983],
	[3300, 0xaaa7a2],
	[3600, 0xf1f3f5]
];
const sea: Ramp = [
	[0, 0x86c3b8],
	[30, 0x4f9aa6],
	[300, 0x2f6d8c],
	[2000, 0x1d4566]
];
const sand = 0xd6c79c;
const rock = 0x8a8580;
const lake = 0x3d7a92;
const foam = 0xe4ece6;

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

function mix(a: number, b: number, t: number): number {
	const ch = (shift: number) =>
		Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
	return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * Colours a tile as RGBA pixels: elevation colours, rock on steep slopes, sand at the shoreline, sea by depth, foam
 * where water meets land, and hillshade lit from the north-west. Relief is exaggerated when zoomed out so mountains still read.
 */
export function shadeTile(
	tile: TerrainTile,
	map: MapInfo,
	metresPerPixel: number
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
		for (let i = 0; i < size; i++) {
			const c = (j + 1) * n + i + 1;
			const metres = toMetres(e[c]);
			const water = tile.cover[j * size + i];
			let colour: number;
			let light = 1;
			if (water !== 0) {
				colour = water === 1 ? ramp(sea, -metres) : lake;
				const p = j * size + i;
				const shore =
					(i > 0 && tile.cover[p - 1] === 0) ||
					(i < size - 1 && tile.cover[p + 1] === 0) ||
					(j > 0 && tile.cover[p - size] === 0) ||
					(j < size - 1 && tile.cover[p + size] === 0);
				if (shore) colour = mix(colour, foam, 0.6);
			} else {
				const dx = (e[c + 1] - e[c - 1]) * k;
				const dy = (e[c + n] - e[c - n]) * k;
				const slope = Math.hypot(dx, dy) / exaggeration;
				colour =
					metres < 4
						? sand
						: mix(ramp(land, metres), rock, Math.min(1, Math.max(0, (slope - 0.6) / 0.6)));
				light = 0.35 + 0.85 * Math.max(0, (-dx * lx - dy * ly + lz) / Math.hypot(dx, dy, 1));
			}
			const o = (j * size + i) * 4;
			out[o] = ((colour >> 16) & 255) * light;
			out[o + 1] = ((colour >> 8) & 255) * light;
			out[o + 2] = (colour & 255) * light;
			out[o + 3] = 255;
		}
	}
	return out;
}
