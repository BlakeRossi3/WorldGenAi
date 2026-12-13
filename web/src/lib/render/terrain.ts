import { BufferImageSource, Geometry, Mesh, Shader, UniformGroup } from 'pixi.js';
import type { MapInfo } from '#lib/data/contract.ts';
import type { TerrainTile } from '#lib/data/tiles.ts';
import { library, PERIOD, waveSum, waveTable, type WaterClock } from './water.ts';

/**
 * Terrain colour on the GPU (ZOOM-016): each tile's fields go up as textures and two shaders colour every tile at
 * every zoom: the land (ground for its climate, forest as canopy or, on tiles that draw trees, the dark floor under
 * them, rock, snow, sand and mangrove mud at the shore, the bed under water, hillshaded from the north-west) and the
 * animated sea and lakes over it. Detail fades in by metres per screen pixel, so zooming sharpens the picture smoothly
 * instead of changing it at each tile level. The hash, value noise and climate rules are vegetation.ts's, ported
 * exactly, so the forest floor lies where plantTrees puts the trees: change both together.
 */

/** Trees are drawn on tiles with pixels finer than this (metres): zoom 13. Coarser tiles paint forest as canopy. */
const TREE_PIXEL = 1.5;

const vec3 = (c: number) =>
	`vec3(${[16, 8, 0].map((s) => (((c >> s) & 255) / 255).toFixed(4)).join(', ')})`;

// Realistic colours (D-017, D-022), led by climate: grass from straw to lush with rain, desert sand, tundra and scree
// above the treeline, forest by its trees; rock on steep slopes and snow above the snowline. Under water, the bed the
// water shader looks through: sand in the shallows, then silt, darker with depth, and coral in warm shallow seas.
const colours = Object.entries({
	SNOW: 0xf1f3f5,
	ROCK: 0x8a8580,
	SCREE: 0x9d9a93,
	TUNDRA: 0x8a8a6c,
	DESERT0: 0xcdb489, // sand, stony ground
	DESERT1: 0xb99d78,
	STRAW0: 0xa59d6c, // cool steppe, warm savanna
	STRAW1: 0xbca86c,
	LUSH0: 0x6a874c, // cool meadow, tropical grass
	LUSH1: 0x63843f,
	FEN: 0x5b6a42,
	SAND0: 0xb8ae96, // cold gravel, temperate, tropical
	SAND1: 0xd6c79c,
	SAND2: 0xe7dcb8,
	MUD: 0x5f5a45,
	FLOOR: 0x232c1d, // the shaded ground between trees
	FOREST0: 0x192519, // canopy from afar (matched to the drawn forest close up): conifer, broadleaf, tropical, dry
	FOREST1: 0x213117,
	FOREST2: 0x1e3214,
	FOREST3: 0x35371e,
	CORAL0: 0x8d7b5b,
	CORAL1: 0x5f8a7d,
	CORAL2: 0xb08a7e,
	BED0: 0xd9c9a0, // seabed at 0, 8, 40 and 200 m
	BED8: 0xc8b68c,
	BED40: 0x9a9474,
	BED200: 0x5f6656,
	LAKEBED: 0x7d7458,
	HAZE: 0xc9d1d0 // the air the far view is seen through
})
	.map(([name, c]) => `const vec3 ${name} = ${vec3(c)};`)
	.join('\n');

// The ground at a fragment, and how it looks. Needs the water library (noiseAt, resolved, uMpp) before it.
const groundLibrary = /* glsl */ `
in vec2 vUV;
uniform sampler2D uElev; // (size + 2)^2 heights in [0, 1] over [uLow, uHigh], border included
uniform sampler2D uWet;  // r ocean, g lake (0 or 1), b sqrt(depth / 1250 m), a rain / 16 mm
uniform sampler2D uNear; // r metres above drainage, g decimetres from a river's water; 255: far
uniform vec4 uColor;     // the mesh's alpha, in a
uniform float uLow;
uniform float uHigh;
uniform float uPixel;    // metres per tile pixel
uniform float uTrees;    // 1 on tiles that draw trees
uniform vec2 uCorner;    // the tile's corner, metres
uniform vec2 uWave;      // the corner modulo PERIOD, for the water library's periodic noise
uniform vec2 uSnowline;  // snowline (m) at the tile's top and bottom edge
uniform float uSea;      // sea level, elevation units
uniform float uMpe;      // metres per elevation unit
${colours}

float sm(float t) { float u = clamp(t, 0.0, 1.0); return u * u * (3.0 - 2.0 * u); }
float sat(float t) { return clamp(t, 0.0, 1.0); }

// cells.ts hash() as a fraction in [0, 1).
float hash(int a, int b, int c) {
	uint h = (uint(a) * 0x27d4eb2du) ^ (uint(b) * 0x165667b1u) ^ (uint(c) * 0x9e3779b1u);
	h = (h ^ (h >> 15u)) * 0x85ebca6bu;
	return float(h ^ (h >> 13u)) / 4294967296.0;
}

// vegetation.ts noise(): gradient noise around 0.5, roughly in [0, 1], on a unit lattice.
float corner(int x, int y, int salt, vec2 d) {
	float a = 6.2831853 * hash(x, y, salt);
	return cos(a) * d.x + sin(a) * d.y;
}
float vnoise(vec2 p, int salt) {
	vec2 i = floor(p);
	vec2 f = p - i;
	vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	int x = int(i.x);
	int y = int(i.y);
	float a = corner(x, y, salt, f);
	float b = corner(x + 1, y, salt, f - vec2(1.0, 0.0));
	float c = corner(x, y + 1, salt, f - vec2(0.0, 1.0));
	float top = a + (b - a) * u.x;
	return clamp(0.5 + 1.4 * (top + (c + (corner(x + 1, y + 1, salt, f - 1.0) - c) * u.x - top) * u.y), 0.0, 1.0);
}

// vegetation.ts Ground, plus what the sea needs.
struct Ground {
	vec2 m;       // position, metres
	vec2 w;       // position modulo PERIOD
	float metres; // above sea level
	vec2 grad;    // rise over run, east and south
	float slope;
	float t;      // mean annual temperature, C
	float rain;   // mm
	float hand;   // m above drainage
	float bank;   // m from a river's water
	float snow;
	float line;   // the snowline here, m
	float water;  // 0 land .. 1 sea or lake, smooth across the shore
	float lake;   // share of the water that is lake
	float depth;  // m
};

float height(vec2 uv) {
	return uLow + texture(uElev, (1.0 + uv * 256.0) / 258.0).r * (uHigh - uLow);
}

Ground ground() {
	Ground g;
	vec2 span = vUV * 256.0 * uPixel;
	g.m = uCorner + span;
	g.w = uWave + span;
	vec2 d = vec2(1.0 / 256.0, 0.0);
	g.grad = vec2(height(vUV + d) - height(vUV - d), height(vUV + d.yx) - height(vUV - d.yx)) * uMpe / (2.0 * uPixel);
	g.slope = length(g.grad);
	g.metres = (height(vUV) - uSea) * uMpe;
	g.line = mix(uSnowline.x, uSnowline.y, vUV.y);
	g.t = -6.0 + 6.5 * (g.line - max(0.0, g.metres)) / 1000.0;
	vec4 wet = texture(uWet, vUV);
	vec2 near = texture(uNear, vUV).rg * 255.0;
	// Rain is dithered over 2×2 blocks (TileExporter): read at a block's middle, the filter averages it back to 4 mm.
	g.rain = texture(uWet, (floor(vUV * 128.0) * 2.0 + 1.0) / 256.0).a * 255.0 * 16.0;
	g.hand = near.r > 254.9 ? 1e9 : near.r;
	g.bank = near.g > 254.9 ? 1e9 : near.g / 10.0;
	// Snow lies up to 500 m lower on shaded north faces, in patches near its line, and not on slopes over ~40 degrees.
	float patches = 300.0 * (vnoise(g.m / 700.0, 14) - 0.5) + 120.0 * (vnoise(g.m / 90.0, 15) - 0.5);
	g.snow = sat((g.metres - g.line + 150.0 + 500.0 * sat(g.grad.y) + patches) / 300.0) * (1.0 - sat((g.slope - 0.9) / 0.5));
	g.water = smoothstep(0.3, 0.7, wet.r + wet.g);
	g.lake = wet.g / max(wet.r + wet.g, 0.001);
	g.depth = wet.b * wet.b * 1250.0;
	return g;
}

float dryLimit(float t) { return 250.0 + 12.0 * max(0.0, t); }
float grassLimit(float t) { return 500.0 + 25.0 * max(0.0, t); }
float riparian(Ground g) { return max(1.0 - sm((g.hand - 1.0) / 5.0), 1.0 - sm((g.bank - 4.0) / 16.0)); }
float marsh(Ground g) {
	return (1.0 - sm((g.hand - 0.5) / 1.5)) * (1.0 - sm((g.slope - 0.02) / 0.04)) * sm((g.rain - 500.0) / 300.0);
}
float mangrove(Ground g) {
	float m = sm((g.t - 22.0) / 2.0) * sm((g.rain - 1300.0) / 400.0) * (1.0 - sm((g.metres - 1.5) / 1.5))
		* (1.0 - sm((g.slope - 0.03) / 0.05));
	return m > 0.0 ? m * sm((vnoise(g.m / 900.0, 7) - 0.45) / 0.15) : 0.0;
}

// Mean tree cover: vegetation.ts canopy().
float canopy(Ground g, bool beach, float mangal) {
	if (g.water >= 0.5 || g.bank < 1.5) return 0.0;
	if (beach) return 0.3 * sm((g.t - 20.0) / 3.0) * sm((g.rain - 700.0) / 500.0);
	float dry = dryLimit(g.t);
	float grass = grassLimit(g.t);
	float open = g.t < 18.0 ? 0.06 : 0.22;
	float c = g.rain < dry ? 0.05 * g.rain / dry
		: g.rain < grass ? open * (0.4 + 0.6 * (g.rain - dry) / (grass - dry))
		: open + (1.0 - open) * sm((g.rain - grass) / (0.4 * grass));
	c = max(max(c, 0.85 * riparian(g)), mangal);
	c *= 1.0 - 0.6 * marsh(g) * (1.0 - mangal);
	return c * sm((g.t - 1.0) / 3.0) * (1.0 - sm((g.slope - 0.7) / 0.7)) * (1.0 - sm(g.snow / 0.3));
}

// Tree cover at the spot: vegetation.ts cover(), its groves and clearings fading out on coarse pixels.
float cover(Ground g, float c, float pixel) {
	float detail = 1.0 - sm((pixel - 8.0) / 40.0);
	if (c == 0.0 || detail == 0.0) return c;
	float n = 1.3 * (0.5 * vnoise(g.m / 140.0, 1) + 0.3 * vnoise(g.m / 55.0, 2) + 0.2 * vnoise(g.m / 19.0, 20) - 0.5);
	float clearing = sm((0.17 - 0.6 * vnoise(g.m / 260.0, 3) - 0.4 * vnoise(g.m / 90.0, 21)) / 0.06);
	float local = sat(c + (0.25 + 1.2 * c * (1.0 - c)) * 2.0 * n) * (1.0 - 0.85 * clearing);
	return c + (local - c) * detail;
}

// Bare ground for the climate: desert, straw to lush grass, fen, tundra, scree.
vec3 grassland(Ground g) {
	float dry = dryLimit(g.t);
	float grass = grassLimit(g.t);
	float warm = sat((g.t - 8.0) / 12.0);
	vec3 straw = mix(STRAW0, STRAW1, warm);
	vec3 c = g.rain < dry
		? mix(mix(DESERT0, DESERT1, vnoise(g.m / 300.0, 3)), straw, sat((g.rain - 0.6 * dry) / (0.4 * dry)))
		: mix(straw, mix(LUSH0, LUSH1, warm), pow(sat((g.rain - dry) / (1.6 * grass - dry)), 1.5));
	c = mix(c, LUSH1, 0.4 * riparian(g));
	c = mix(c, FEN, marsh(g));
	// Above the treeline (RENDER-012): alpine meadow, then scree towards the snowline.
	c = mix(TUNDRA, c, sat((g.t - 0.5) / 3.0));
	return mix(c, SCREE, sat((-3.0 - g.t) / 3.0));
}

// The canopy from afar: dark conifers in the cold, broadleaf green, tropical, and olive where it is dry.
vec3 canopyColour(Ground g) {
	float grass = grassLimit(g.t);
	vec3 c = mix(FOREST0, FOREST1, sat((g.t - 1.0) / 6.0));
	c = mix(c, FOREST2, sat((g.t - 16.0) / 5.0));
	return mix(c, FOREST3, sat(1.0 - (g.rain - grass) / (0.5 * grass)) * sat((g.t - 10.0) / 6.0));
}

// Grain a few metres across (grass tufts, crowns): gradient noise whose octaves fade in once they are a few pixels.
float grain(Ground g) {
	return 1.4 * (resolved(8.0) * noiseAt(g.w, 8.0) + 0.6 * resolved(4.0) * noiseAt(g.w + 17.0, 4.0));
}

// Land colour, unlit, and the texture's shading.
vec3 landColour(Ground g, out float shade) {
	float fine = 1.0 - sat((uMpp - 2.0) / 10.0); // pixel-scale texture fades out from 2 m per pixel
	float mangal = mangrove(g);
	bool beach = g.metres < 4.0 && mangal < 0.5;
	float t = sat((g.t + 5.0) / 30.0);
	vec3 c = beach ? (t < 0.6 ? mix(SAND0, SAND1, t / 0.6) : mix(SAND1, SAND2, (t - 0.6) / 0.4)) : grassland(g);
	// Close up, grass grows in patches, greener and drier.
	c = mix(c, STRAW1, 0.3 * fine * vnoise(g.m / 12.0, 11));
	c = mix(c, MUD, mangal);
	// Beaches: wet sand below a wavering waterline, and a faint line of wrack where the high tide left it.
	float lapped = 1.0 - sm((g.metres - 0.5 - 0.4 * vnoise(g.m / 30.0, 16)) / 0.3);
	float wrack = 1.0 - sat(abs(g.metres - 1.7 - 0.5 * vnoise(g.m / 60.0, 17)) / 0.12);
	if (beach) c *= 1.0 - 0.2 * lapped - 0.12 * wrack * sat(1.0 - uMpp / 3.0);
	// Scree below the crags on cold slopes, speckled.
	float rock = sat((g.slope - 0.6 + 0.25 * sat((1.0 - g.t) / 4.0)) / 0.6); // bare rock on steep faces, sooner up high
	float scree = sm((g.slope - 0.35) / 0.25) * (1.0 - rock) * sat((6.0 - g.t) / 6.0);
	c = mix(c, SCREE * (0.9 + 0.2 * fine * vnoise(g.m / 4.0, 18)), scree);
	// Rock in strata: bands by height, wavering, that show from ~8 m per pixel.
	float strata = sin(g.metres / 18.0 + 5.0 * vnoise(g.m / 500.0, 19)) * sat(1.0 - uMpp / 8.0);
	c = mix(c, ROCK * (1.0 + 0.1 * strata), rock);
	float wood = cover(g, canopy(g, beach, mangal), max(uMpp, uPixel));
	bool trees = uTrees > 0.5;
	// From afar, crowns fill more of the ground than their share of it (they are wider than their spacing).
	c = trees ? mix(c, FLOOR, wood * 0.9) : mix(c, canopyColour(g), sat(1.5 * wood));
	c = mix(c, SNOW, g.snow);
	shade = (1.0 + 0.16 * fine * (vnoise(g.m / 40.0, 12) - 0.5))
		* (1.0 + (0.06 + (trees ? 0.0 : 0.14 * wood)) * fine * grain(g));
	return c;
}

// The sea or lake bed, unlit.
vec3 bedColour(Ground g) {
	float d = g.depth;
	vec3 c = d < 8.0 ? mix(BED0, BED8, d / 8.0) : d < 40.0 ? mix(BED8, BED40, (d - 8.0) / 32.0)
		: mix(BED40, BED200, sat((d - 40.0) / 160.0));
	// Coral heads and sand channels in warm shallow seas.
	float reef = sat((-6.0 + 6.5 * g.line / 1000.0 - 21.0) / 2.0) * (1.0 - sat((d - 20.0) / 20.0));
	if (reef > 0.0) {
		float fine = 1.0 - sat((uMpp - 2.0) / 10.0);
		float spots = sat((0.6 * vnoise(vec2(g.m.x + 0.6 * g.m.y, g.m.y - 0.6 * g.m.x) / 16.0, 5)
			+ 0.4 * vnoise(g.m / 5.3, 13) - 0.42) / 0.2) * fine + 0.5 * (1.0 - fine);
		vec3 coral = mix(mix(CORAL0, CORAL1, vnoise(g.m / 40.0, 6)), CORAL2, vnoise(g.m / 9.0, 8) * 0.5);
		c = mix(c, coral, reef * spots * 0.8);
	}
	return mix(c, LAKEBED, g.lake);
}

// Sunlight from the north-west, 45 degrees up. Relief is exaggerated as the view widens (1x at 15 m per pixel, at
// most 6x from 540), smoothly, so ranges read from afar without the small hills turning to crumpled paper; the
// contrast grows with height (RENDER-011), soft on the plains and crisp on the peaks.
float light(Ground g) {
	vec3 n = normalize(vec3(-g.grad * clamp(sqrt(uMpp / 30.0), 1.0, 6.0), 1.0));
	float l = 0.35 + 0.85 * max(0.0, dot(n, SUN));
	return 0.95 + (l - 0.95) * (0.8 + 0.5 * sat(g.metres / 2500.0));
}

// Aerial perspective (RENDER-010): from afar the ground is seen through more air, lighter and softer.
vec3 aerial(vec3 c) {
	return mix(c, HAZE, 0.18 * smoothstep(30.0, 800.0, uMpp));
}

vec3 colourAt(Ground g) {
	float shade = 1.0;
	vec3 land = g.water < 0.999 ? landColour(g, shade) : vec3(0.0);
	vec3 c = g.water > 0.001 ? mix(land, bedColour(g), g.water) : land;
	float l = light(g);
	// Snow in shadow takes the blue of the sky.
	c = mix(c, c * vec3(0.82, 0.9, 1.08), g.snow * sat((1.0 - l) / 0.5));
	return c * mix(shade, 1.0, g.water) * l;
}
`;

const vertex = /* glsl */ `#version 300 es
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
	mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
	vUV = aUV;
}
`;

const landFragment = /* glsl */ `#version 300 es
out vec4 finalColor;
${library}
${groundLibrary}
void main() {
	finalColor = vec4(aerial(min(colourAt(ground()), 1.0)), 1.0) * uColor.a;
}
`;

// The sea and lakes, over the land (and the rivers running into them).
const waterFragment = /* glsl */ `#version 300 es
out vec4 finalColor;
${library}
${groundLibrary}
${waveSum(waveTable())}
void main() {
	Ground g = ground();
	if (g.water < 0.004) discard;
	float lake = g.lake;
	float depth = g.depth;
	vec2 m = g.w;

	// Wind: drifting slicks on the sea, gusts (cat's paws) sweeping across lakes.
	float slick = noiseAt(m + WIND * uDrift, 8192.0) + 0.5 * noiseAt(m + WIND * uDrift * 1.4, 4096.0);
	float gust = 0.3 + 1.1 * clamp(noiseAt(m - WIND * uTime * 5.0, 512.0) + noiseAt(m - WIND * uDrift, 4096.0) + 0.5, 0.0, 1.0);
	float hidden;
	vec2 slope = waveSlope(m, lake, gust, hidden);
	vec3 n = normalize(vec3(-slope, 1.0));
	float roughness = 0.0012 + hidden * (1.0 + 0.5 * slick * (1.0 - lake));

	vec3 bed = bedColour(g) * light(g) * (1.0 + 0.9 * caustics(m) * exp(-depth / 3.0) * (1.0 - 0.6 * lake));
	vec3 extinction = mix(vec3(2.5, 9.0, 18.0), vec3(1.6, 4.0, 5.5), lake);
	vec3 deep = mix(vec3(0.07, 0.22, 0.34), vec3(0.1, 0.25, 0.28), lake);
	vec3 colour = shadeWater(bed, depth, extinction, deep, n, roughness) * (1.0 + 0.05 * slick * (1.0 - lake));
	// Water roughened by waves too small to draw reflects more sky: gusts read as drifting lighter patches.
	colour = mix(colour, SKY, clamp(hidden * 6.0, 0.0, 0.14));

	// Shore: the water's edge laps up and down the beach; on the sea, breaking waves roll in over the shallows.
	// Both scale with the pixel size (up to 8x) so they stay visible and moving when zoomed out.
	float grow = clamp(uMpp / 1.5, 1.0, 8.0);
	float lap = (0.2 + 0.14 * sin(uTime * 0.9 + noiseAt(m, 64.0) * 7.0)) * (1.0 - 0.55 * lake) * grow;
	float swash = smoothstep(lap, 0.0, depth) * (1.0 - 0.4 * lake);
	float b = fract(depth / (1.1 * grow) + uTime / 6.0 + noiseAt(m, 128.0) * 1.5);
	float tail = clamp(1.0 - (b - 0.7) / 0.3, 0.0, 1.0);
	float surf = smoothstep(0.64, 0.7, b) * tail * tail * smoothstep(3.5 * grow, 0.4, depth) * (1.0 - lake);
	// Whitecaps where the waves steepen enough to break (open sea only).
	float whitecap = smoothstep(0.25, 0.36, length(slope)) * (1.0 - lake);
	float foam = clamp((swash + surf + whitecap) * foamTexture(m), 0.0, 1.0);
	colour = mix(colour, FOAM, foam * 0.9);

	finalColor = vec4(aerial(colour), 1.0) * g.water * uColor.a;
}
`;

// GLSL ES 3.00 (WebGL 2) for integer hashing; Pixi compiles shaders without a version line as WebGL 1's.
const program = (fragment: string) => ({
	vertex,
	fragment,
	preferredFragmentPrecision: 'highp' as const
});
const landProgram = program(landFragment);
const waterProgram = program(waterFragment);
/** The terrain shaders, for warming up (MapRenderer). */
export const terrainPrograms = [landProgram, waterProgram];

/** A tile's fields as texture data: see tileMeshes. Pure, so it can run in a worker. */
export interface TileData {
	/** (size + 2)^2 half floats: elevation, border included, scaled to [0, 1] over [low, high]. */
	elev: Uint16Array;
	/** RGBA per pixel: ocean, lake (255 or 0, so filtering gives smooth shores), √(depth / 1,250 m), rain / 16 mm. */
	wet: Uint8Array;
	/** RG per pixel: metres above the nearest river or lake, decimetres from a river's water (255: far). */
	near: Uint8Array;
	low: number;
	high: number;
	/** Any sea or lake on the tile. */
	water: boolean;
}

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

/** IEEE half-float bits of `v` in [0, 1], rounded (values under 2^-14 become 0). */
export function toHalf(v: number): number {
	f32[0] = v;
	const x = u32[0];
	const e = ((x >> 23) & 0xff) - 112;
	return e <= 0 ? 0 : ((e << 10) | ((x & 0x7fffff) >> 13)) + ((x >> 12) & 1);
}

/** The textures' data for a decoded tile. */
export function tileData(tile: TerrainTile, map: MapInfo): TileData {
	const size = map.tileSize;
	let low = Infinity;
	let high = -Infinity;
	for (const e of tile.elevation) {
		if (e < low) low = e;
		if (e > high) high = e;
	}
	const scale = 1 / (high - low || 1);
	const elev = new Uint16Array(tile.elevation.length);
	for (let i = 0; i < elev.length; i++) elev[i] = toHalf((tile.elevation[i] - low) * scale);
	const wet = new Uint8Array(size * size * 4);
	const near = new Uint8Array(size * size * 2);
	let water = false;
	for (let j = 0; j < size; j++)
		for (let i = 0; i < size; i++) {
			const p = j * size + i;
			wet[p * 4] = tile.cover[p] === 1 ? 255 : 0;
			wet[p * 4 + 1] = tile.cover[p] === 2 ? 255 : 0;
			wet[p * 4 + 2] = tile.depth[p];
			wet[p * 4 + 3] = tile.rain[p];
			near[p * 2] = tile.hand[p];
			near[p * 2 + 1] = tile.bank[p];
			water ||= tile.cover[p] !== 0;
		}
	return { elev, wet, near, low, high, water };
}

const texture = (
	resource: Uint16Array | Uint8Array,
	size: number,
	format: 'r16float' | 'rgba8unorm' | 'rg8unorm'
) =>
	new BufferImageSource({
		resource,
		width: size,
		height: size,
		format,
		alphaMode: 'no-premultiply-alpha',
		scaleMode: 'linear'
	});

/**
 * Tile (z, x, y)'s land mesh and, if it has sea or lake, its water mesh: quads over its square of the map sharing one
 * geometry and the tile's textures. Free them with destroyTile.
 */
export function tileMeshes(
	clock: WaterClock,
	data: TileData,
	map: MapInfo,
	z: number,
	x: number,
	y: number
): Mesh<Geometry, Shader>[] {
	const size = map.width / 2 ** z;
	const metresPerUnit = map.kilometresPerUnit * 1000;
	const [x0, y0] = [x * size, y * size];
	const pixel = (size / map.tileSize) * metresPerUnit;
	const { height, snowlineNorth: north, snowlineSouth: south } = map;
	const snowline = (mapY: number) => north + ((south - north) * mapY) / height;
	const tile = new UniformGroup({
		uLow: { value: data.low, type: 'f32' },
		uHigh: { value: data.high, type: 'f32' },
		uPixel: { value: pixel, type: 'f32' },
		uTrees: { value: pixel < TREE_PIXEL ? 1 : 0, type: 'f32' },
		uCorner: { value: [x0 * metresPerUnit, y0 * metresPerUnit], type: 'vec2<f32>' },
		// The corner reduced modulo PERIOD in double precision.
		uWave: {
			value: [(x0 * metresPerUnit) % PERIOD, (y0 * metresPerUnit) % PERIOD],
			type: 'vec2<f32>'
		},
		uSnowline: { value: [snowline(y0), snowline(y0 + size)], type: 'vec2<f32>' },
		uSea: { value: map.seaLevel, type: 'f32' },
		uMpe: { value: map.metresPerElevation, type: 'f32' }
	});
	const geometry = new Geometry({
		attributes: {
			aPosition: [x0, y0, x0 + size, y0, x0 + size, y0 + size, x0, y0 + size],
			aUV: [0, 0, 1, 0, 1, 1, 0, 1]
		},
		indexBuffer: [0, 1, 2, 0, 2, 3]
	});
	const resources = {
		uElev: texture(data.elev, map.tileSize + 2, 'r16float'),
		uWet: texture(data.wet, map.tileSize, 'rgba8unorm'),
		uNear: texture(data.near, map.tileSize, 'rg8unorm'),
		tile,
		water: clock.uniforms
	};
	return (data.water ? [landProgram, waterProgram] : [landProgram]).map(
		(gl) => new Mesh({ geometry, shader: Shader.from({ gl, resources }) })
	);
}

/** Frees what tileMeshes made, textures included. */
export function destroyTile(meshes: Mesh<Geometry, Shader>[]): void {
	const { uElev, uWet, uNear } = meshes[0].shader!.resources;
	for (const t of [uElev, uWet, uNear]) (t as BufferImageSource).destroy();
	meshes[0].geometry.destroy();
	for (const m of meshes) {
		m.shader?.destroy();
		m.destroy();
	}
}
