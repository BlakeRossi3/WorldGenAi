import type { MapInfo } from '#lib/data/contract.ts';
import type { TerrainTile } from '#lib/data/tiles.ts';
import { hash } from './cells.ts';
import {
	beach,
	clamp,
	cover,
	dryLimit,
	grassLimit,
	ground,
	type Ground,
	mangrove,
	marsh,
	noise,
	readGround,
	riparian,
	temperature
} from './vegetation.ts';

type Ramp = [number, number][]; // [metres, 0xRRGGBB], ascending

// Realistic colours for close zoom (D-017, D-022), led by climate: grass from straw to lush with rain, desert sand,
// tundra and scree above the treeline, forest by its trees; rock on steep slopes and snow above the snowline. Under water
// this is the bed, which the water shader looks through (water.ts): sand in the shallows, then silt, darker with depth,
// and coral in warm shallow seas.
const snow = 0xf1f3f5;
const seabed: Ramp = [
	[0, 0xd9c9a0],
	[8, 0xc8b68c],
	[40, 0x9a9474],
	[200, 0x5f6656]
];
const lakebed = 0x7d7458;
const rock = 0x8a8580;
const scree = 0x9d9a93;
const tundra = 0x8a8a6c;
const desert = [0xcdb489, 0xb99d78]; // sand, stony ground
const straw = [0xa59d6c, 0xbca86c]; // cool steppe, warm savanna
const lush = [0x6a874c, 0x63843f]; // cool meadow, tropical grass
const fen = 0x5b6a42;
const sand = [0xb8ae96, 0xd6c79c, 0xe7dcb8]; // cold gravel, temperate, tropical
const mud = 0x5f5a45;
const floor = 0x232c1d; // the shaded ground between trees, on tiles that draw them
const forest = [0x203020, 0x2a3f1d, 0x26401a, 0x444727]; // canopy from afar (matched to z13 trees): conifer, broadleaf, tropical, dry
const coral = [0x8d7b5b, 0x5f8a7d, 0xb08a7e];

/** Trees are drawn on tiles with pixels finer than this (metres): zoom 13. Coarser tiles paint forest as canopy. */
export const TREE_PIXEL = 1.5;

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

/** Bare ground (before trees, rock and snow) for the climate: desert, straw to lush grass, fen, tundra, scree. */
function grassland(g: Ground): number {
	const dry = dryLimit(g.t);
	const grass = grassLimit(g.t);
	const warm = clamp((g.t - 8) / 12);
	let c =
		g.rain < dry
			? mix(
					mix(desert[0], desert[1], noise(g.x / 300, g.y / 300, 3)),
					mix(straw[0], straw[1], warm),
					clamp((g.rain - 0.6 * dry) / (0.4 * dry))
				)
			: mix(
					mix(straw[0], straw[1], warm),
					mix(lush[0], lush[1], warm),
					clamp((g.rain - dry) / (1.6 * grass - dry)) ** 1.5
				);
	c = mix(c, lush[1], 0.4 * riparian(g));
	c = mix(c, fen, marsh(g));
	c = mix(tundra, c, clamp((g.t + 3) / 4));
	return mix(c, scree, clamp((-3 - g.t) / 3));
}

/** The canopy's colour from afar: dark conifers in the cold, broadleaf green, tropical, and olive where it is dry. */
function canopyColour(g: Ground): number {
	const grass = grassLimit(g.t);
	let c = mix(forest[0], forest[1], clamp((g.t - 1) / 6));
	c = mix(c, forest[2], clamp((g.t - 16) / 5));
	return mix(c, forest[3], clamp(1 - (g.rain - grass) / (0.5 * grass)) * clamp((g.t - 10) / 6));
}

const clampChannel = (v: number) => Math.max(0, Math.min(255, v));

/**
 * Colours a tile as RGBA pixels: ground for its climate, forest (canopy from afar; on tiles finer than TREE_PIXEL the
 * shaded floor the trees stand on), rock on steep slopes, snow above the snowline (which runs linearly from
 * `snowline[0]` at the tile's top to `snowline[1]` at its bottom, in metres; up to 500 m lower on shaded north faces)
 * except on cliffs, sand or mangrove mud at the shoreline, the bed under water, all hillshaded from the north-west.
 * `x0`, `y0` is the tile's corner in metres. Relief is exaggerated when zoomed out so mountains still read.
 */
export function shadeTile(
	tile: TerrainTile,
	map: MapInfo,
	x0: number,
	y0: number,
	metresPerPixel: number,
	snowline: [number, number]
): Uint8ClampedArray {
	const size = map.tileSize;
	const n = size + 2;
	const e = tile.elevation;
	const exaggeration = Math.min(30, Math.max(1, metresPerPixel / 60));
	const k = (map.metresPerElevation * exaggeration) / (2 * metresPerPixel);
	const [lx, ly, lz] = [-0.5, -0.5, 0.707]; // towards the light: north-west, 45° up
	const trees = metresPerPixel < TREE_PIXEL;
	const fine = 1 - clamp((metresPerPixel - 2) / 10); // pixel-scale texture fades on coarser tiles
	const g = ground();
	const out = new Uint8ClampedArray(size * size * 4);
	for (let j = 0; j < size; j++) {
		const line = snowline[0] + ((snowline[1] - snowline[0]) * (j + 0.5)) / size;
		for (let i = 0; i < size; i++) {
			const c = (j + 1) * n + i + 1;
			const dx = (e[c + 1] - e[c - 1]) * k;
			const dy = (e[c + n] - e[c - n]) * k;
			readGround(tile, map, x0, y0, metresPerPixel, line, i, j, g);
			let colour: number;
			let grain = 0;
			let shade = 1;
			if (g.water === 1) {
				colour = ramp(seabed, tile.depth[c] * map.metresPerElevation);
				// Coral heads and sand channels in warm shallow seas.
				const reef =
					clamp((temperature(line, 0) - 21) / 2) *
					(1 - clamp((tile.depth[c] * map.metresPerElevation - 20) / 20));
				if (reef > 0) {
					const patch =
						fine > 0
							? clamp(
									(0.6 * noise((g.x + 0.6 * g.y) / 16, (g.y - 0.6 * g.x) / 16, 5) +
										0.4 * noise(g.x / 5.3, g.y / 5.3, 13) -
										0.42) /
										0.2
								) *
									fine +
								0.5 * (1 - fine)
							: 0.5;
					colour = mix(
						colour,
						mix(
							mix(coral[0], coral[1], noise(g.x / 40, g.y / 40, 6)),
							coral[2],
							noise(g.x / 9, g.y / 9, 8) * 0.5
						),
						reef * patch * 0.8
					);
				}
			} else if (g.water === 2) {
				colour = lakebed;
			} else {
				const t = clamp((g.t + 5) / 30);
				colour = beach(g)
					? t < 0.6
						? mix(sand[0], sand[1], t / 0.6)
						: mix(sand[1], sand[2], (t - 0.6) / 0.4)
					: grassland(g);
				// Close up, grass grows in patches, greener and drier.
				if (fine > 0) colour = mix(colour, straw[1], 0.3 * fine * noise(g.x / 12, g.y / 12, 11));
				colour = mix(colour, mud, mangrove(g));
				colour = mix(colour, rock, clamp((g.slope - 0.6) / 0.6));
				const wood = cover(g, metresPerPixel);
				colour = mix(colour, trees ? floor : canopyColour(g), wood * (trees ? 0.9 : 0.95));
				colour = mix(colour, snow, g.snow);
				grain = (0.06 + (trees ? 0 : 0.14 * wood)) * fine;
				if (fine > 0) shade = 1 + 0.16 * fine * (noise(g.x / 40, g.y / 40, 12) - 0.5);
			}
			// Grain: patchy grass and, from afar, the crowns of a forest.
			if (grain)
				shade *=
					1 +
					grain *
						(hash(Math.round(g.x / metresPerPixel), Math.round(g.y / metresPerPixel), 9) /
							4294967296 -
							0.5) *
						2;
			const light =
				shade *
				(0.35 + 0.85 * Math.max(0, (-dx * lx - dy * ly + lz) / Math.sqrt(dx * dx + dy * dy + 1)));
			const o = (j * size + i) * 4;
			out[o] = clampChannel(((colour >> 16) & 255) * light);
			out[o + 1] = clampChannel(((colour >> 8) & 255) * light);
			out[o + 2] = clampChannel((colour & 255) * light);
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
