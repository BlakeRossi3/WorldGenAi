import {
	DataTexture,
	FloatType,
	GLSL3,
	LinearFilter,
	LinearMipmapLinearFilter,
	RawShaderMaterial,
	RedFormat,
	RepeatWrapping,
	RGBAFormat,
	UnsignedByteType,
	WebGLRenderTarget,
	type IUniform,
	type PixelFormat,
	type TextureDataType
} from 'three';
import type { MapInfo } from '#lib/data/contract.ts';
import { BORDER } from '#lib/data/tiles.ts';
import { snowline, TREE_PIXEL, type Prepared } from './prepare.ts';
import { airLibrary, heightLibrary, placeLibrary, treeLibrary, type Shared } from './space.ts';
import { GROVES } from './vegetation.ts';
import { library, PERIOD, waveSum, waveTable } from './water.ts';

/*
 * How the ground looks. Each tile's colour is painted once, when it arrives, into a texture of its own (RENDER-004,
 * D-034): ground for its climate, forest as canopy, rock, snow, sand and mangrove mud, the bed under water, light and
 * shade. Because it is painted once it can afford noise at every scale from 60 km down to a pixel, so there is
 * something to see at every zoom (RENDER-014). Drawing a frame then costs one texture read a pixel, plus, right down at
 * the ground, the grain of what it is made of (RENDER-015). The hash, noise and tree cover are vegetation.ts's, ported
 * exactly, so the forest floor lies where plantTrees puts the trees: change both together.
 */

/** Width of a tile's painted texture, pixels: two to a height sample. */
const PAINT = 512;

const vec3 = (c: number) =>
	`vec3(${[16, 8, 0].map((s) => (((c >> s) & 255) / 255).toFixed(4)).join(', ')})`;

// Realistic colours (D-017, D-022), led by climate: grass from straw to lush with rain, desert sand, tundra and scree
// above the treeline, forest by its trees; rock on steep slopes and snow above the snowline. Under water, the bed the
// water shader looks through: sand in the shallows, then silt, darker with depth, and coral in warm shallow seas.
const colours = Object.entries({
	SNOW: 0xe9edf2,
	ROCK: 0x8a8580,
	ROCK1: 0x978a79, // sandstone
	ROCK2: 0x696666, // basalt
	SCREE: 0x9d9a93,
	TUNDRA: 0x8a8a6c,
	DESERT0: 0xcdb489, // sand, stony ground
	DESERT1: 0xb99d78,
	DUNE0: 0xdcc08c,
	DUNE1: 0xc99865,
	REDROCK: 0xa9694a,
	SALT: 0xe8e2d6,
	STRAW0: 0xa59d6c, // cool steppe, warm savanna
	STRAW1: 0xbca86c,
	LUSH0: 0x6a874c, // cool meadow, tropical grass
	LUSH1: 0x63843f,
	FEN: 0x5b6a42,
	SAND0: 0xb8ae96, // cold gravel, temperate, tropical
	SAND1: 0xd6c79c,
	SAND2: 0xe7dcb8,
	MUD: 0x5f5a45,
	FLOOR: 0x36422a, // the shaded ground between trees
	FOREST0: 0x26392a, // canopy from afar (matched to the drawn forest close up): conifer, broadleaf, tropical, dry
	FOREST1: 0x384f28,
	FOREST2: 0x2f4c23,
	FOREST3: 0x4e5230,
	BUSH: 0x72714c,
	CORAL0: 0x8d7b5b,
	CORAL1: 0x5f8a7d,
	CORAL2: 0xb08a7e,
	BED0: 0xd9c9a0, // seabed at 0, 8, 40 and 200 m
	BED8: 0xc8b68c,
	BED40: 0x9a9474,
	BED200: 0x5f6656,
	LAKEBED: 0x86805e,
	WEED: 0x33421f,
	ICE0: 0x5b9a98, // lakes, shelf and depths: glacial with rock flour, clear, peat-brown, green with algae
	ICE1: 0x1c4f60,
	CLEAR0: 0x3a7078,
	CLEAR1: 0x0e2b3f,
	PEAT0: 0x4b3f26,
	PEAT1: 0x1b201d,
	ALGAE0: 0x66794f,
	ALGAE1: 0x1f3d37,
	SHELF0: 0x3f7f86, // seas, shelf and depths: cold, warm
	SHELF1: 0x2f9c9f,
	SILT: 0x2f5650,
	OCEAN0: 0x1a3d57,
	OCEAN1: 0x143f63
})
	.map(([name, c]) => `const vec3 ${name} = ${vec3(c)};`)
	.join('\n');

const cellLibrary = (at = 'i + o') => /* glsl */ `
// Cells around scattered points: x the distance to the nearest edge between two, yz the way to its point, w its number.
vec4 cells(vec2 p) {
	vec2 i = floor(p), f = p - i;
	vec2 best = vec2(0.0);
	float d1 = 9.0, d2 = 9.0, id = 0.0;
	for (int y = -1; y <= 1; y++)
		for (int x = -1; x <= 1; x++) {
			vec2 o = vec2(x, y);
			vec2 h = hash22(${at});
			vec2 r = o + 0.5 + 0.42 * h - f;
			float d = dot(r, r) + 0.12 * (1.0 + h.y); // some cells large, some small
			if (d < d1) { d2 = d1; d1 = d; best = r; id = h.x; }
			else if (d < d2) d2 = d;
		}
	return vec4(sqrt(d2) - sqrt(d1), best, id);
}
`;

const paintVertex = /* glsl */ `
in vec3 position;
out vec2 vUV;
void main() {
	vUV = position.xy * 0.5 + 0.5;
	gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const glslTable = (name: string, rows: readonly (readonly number[])[]) =>
	`const vec3 ${name}[${rows.length}] = vec3[](${rows.map((r) => `vec3(${r.map((v) => v.toFixed(4)).join(', ')})`).join(', ')});`;

const paintFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
layout(location = 0) out vec4 outColour;
layout(location = 1) out vec4 outMatter;
uniform sampler2D uElev; // heights, metres, border included; over water, its surface
uniform sampler2D uWet;  // r ocean, g lake (0 or 1), b sqrt(depth / 1250 m) (on land: blown sand), a rain / 16 mm
uniform sampler2D uNear; // r metres above drainage, g decimetres from a river's water (255: far), b shadow of the hills, a sky seen
uniform float uPixel;    // metres per height sample
uniform float uTrees;    // 1 on tiles that draw trees
uniform vec2 uCorner;    // the tile's corner, metres
uniform vec2 uWave;      // the corner modulo PERIOD, for the water library's periodic noise
uniform vec2 uSnowline;  // snowline (m) at the tile's top and bottom edge
${library}
${cellLibrary()}
${heightLibrary}
${colours}
${glslTable('GROVES', GROVES)}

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

// Noise at every wavelength from 'longest' down to what a pixel can hold, about -1 to 1, finer ones a little fainter:
// patchy however far in or out you look.
float mosaic(vec2 m, float longest, int salt) {
	float sum = 0.0;
	float wavelength = longest, strength = 0.9;
	for (int i = 0; i < 16; i++) {
		if (wavelength < 2.5 * mpp || wavelength < 6.0) break;
		sum += strength * (vnoise(m / wavelength + float(i) * 7.3, salt + i) - 0.5) * smoothstep(2.5, 5.0, wavelength / mpp);
		wavelength *= 0.47;
		strength *= 0.88;
	}
	return sum;
}

// vegetation.ts Ground, plus what the sea needs.
struct Ground {
	vec2 m;       // position, metres
	vec2 w;       // position modulo PERIOD
	float metres; // above sea level
	vec2 grad;    // rise over run, east and south
	float slope;
	float hollow; // -1 on ridges .. 1 in gullies and valley floors, at the scale of a few pixels
	float t;      // mean annual temperature, C
	float rain;   // mm
	float hand;   // m above drainage
	float bank;   // m from a river's water
	float shadow; // share of the sun hidden by hills
	float sky;    // share of the sky seen
	float snow;
	float line;   // the snowline here, m
	float water;  // 0 land .. 1 sea or lake, smooth across the shore
	float lake;   // share of the water that is lake
	float depth;  // m
	float sand;   // share of the ground under blown sand
	float arid;   // 0 where grass grows .. 1 desert
	float wash;   // m above the dry bed of its brook, in a desert
};

// Relief is drawn stronger as pixels grow (1x to 15 m a pixel, 6x from 540), so ranges read from afar.
float exaggeration() { return clamp(sqrt(mpp / 15.0), 1.0, 6.0); }

float height(vec2 uv) { return heightAt(uElev, uv); }

// How far the ground lies below the mean of points 'reach' samples away either way, in units of that distance.
float dip(vec2 uv, float h, float reach) {
	vec2 d = vec2(reach / 256.0, 0.0);
	return (0.25 * (height(uv + d) + height(uv - d) + height(uv + d.yx) + height(uv - d.yx)) - h) / (reach * uPixel);
}

float dryLimit(float t) { return 250.0 + 12.0 * max(0.0, t); }

Ground ground() {
	Ground g;
	vec2 span = vUV * 256.0 * uPixel;
	g.m = uCorner + span;
	g.w = uWave + span;
	vec2 d = vec2(1.0 / 256.0, 0.0);
	g.grad = vec2(height(vUV + d) - height(vUV - d), height(vUV + d.yx) - height(vUV - d.yx)) / (2.0 * uPixel);
	g.slope = length(g.grad);
	g.metres = height(vUV);
	// Hollows at two scales.
	g.hollow = clamp(exaggeration() * (4.0 * dip(vUV, g.metres, 1.0) + 5.0 * dip(vUV, g.metres, 6.0)), -1.0, 1.0);
	g.line = mix(uSnowline.x, uSnowline.y, vUV.y);
	g.t = -6.0 + 6.5 * (g.line - max(0.0, g.metres)) / 1000.0;
	vec4 wet = texture(uWet, vUV);
	vec4 near = texture(uNear, vUV) * 255.0;
	// Rain is dithered over 2×2 blocks (TileExporter): averaged over a sample's width, the filter evens it out to 4 mm.
	vec2 half_ = vec2(0.5, -0.5) / 256.0;
	g.rain = 0.25 * (texture(uWet, vUV + half_.xx).a + texture(uWet, vUV + half_.xy).a + texture(uWet, vUV + half_.yx).a + texture(uWet, vUV + half_.yy).a) * 255.0 * 16.0;
	g.hand = near.r > 254.9 ? 1e9 : near.r;
	g.bank = near.g > 254.9 ? 1e9 : near.g / 10.0;
	g.shadow = near.b / 255.0;
	g.sky = near.a / 255.0;
	// Snow lies up to 500 m lower on shaded north faces, in patches near its line, gathers in hollows, and does not hold
	// on slopes over ~45 degrees, more or less, or on blown ridges.
	float patches = 500.0 * mosaic(g.m, 3000.0, 14) + 350.0 * g.hollow;
	g.snow = sat((g.metres - g.line + 150.0 + 500.0 * sat(g.grad.y) + patches) / 300.0) * (1.0 - sm((g.slope + 0.3 * mosaic(g.m, 900.0, 30) - 0.8) / 0.3));
	g.water = smoothstep(0.3, 0.7, wet.r + wet.g);
	g.lake = wet.g / max(wet.r + wet.g, 0.001);
	g.depth = wet.b * wet.b * 1250.0;
	g.sand = wet.b * (1.0 - g.water);
	g.arid = sat(4.0 * (0.95 - g.rain / dryLimit(g.t)));
	g.wash = g.arid > 0.0 ? g.hand - 1.0 - max(0.0, (500.0 - g.rain) / 20.0) : 1e9;
	return g;
}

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
	// Thinner on wide views, where a line of trees narrower than a pixel would look like a dark worm.
	c = max(max(c, 0.85 * riparian(g) * (1.0 - 0.65 * smoothstep(40.0, 160.0, mpp))), mangal);
	c = max(c, 0.24 * g.arid * sat(g.metres) * (1.0 - sm((g.wash - 1.0) / 5.0))) * (1.0 - g.sand);
	c += 1.2 * c * (1.0 - c) * clamp(2.0 * g.grad.y, -0.5, 0.5);
	c *= 1.0 - 0.6 * marsh(g) * (1.0 - mangal);
	return c * sm((g.t - 1.0) / 3.0) * (1.0 - sm((g.slope - 0.7) / 0.7)) * (1.0 - sm(g.snow / 0.3));
}

// Tree cover at m, 'hand' above its brook: vegetation.ts cover(), patterns under a few pixels across fading into their mean.
float cover(vec2 m, float hand, float c) {
	if (c == 0.0) return 0.0;
	float n = -0.3 * sm((hand - 25.0) / 130.0);
	for (int i = 0; i < GROVES.length(); i++) {
		vec3 k = GROVES[i];
		float seen = smoothstep(2.0, 5.0, k.x / mpp);
		if (seen > 0.0) n += seen * k.y * (vnoise(m / k.x, int(k.z)) - 0.5);
	}
	return sat(c + (0.5 + 2.4 * c * (1.0 - c)) * n) * (1.0 - 0.9 * sm((-n - 0.45) / 0.2));
}

// Bare ground for the climate: desert, straw to lush grass, fen, tundra, scree. Hollows hold water and ridges dry out,
// and no two stretches of country get quite the same rain, so greens and golds run through each other at every scale.
vec3 grassland(Ground g, out float bare) {
	float dry = dryLimit(g.t);
	float grass = grassLimit(g.t);
	float warm = sat((g.t - 8.0) / 12.0);
	float rain = g.rain * (1.0 + 0.35 * mosaic(g.m, 60000.0, 40) + 0.4 * g.hollow);
	vec3 straw = mix(STRAW0, STRAW1, warm);
	vec3 c = rain < dry
		? mix(mix(DESERT0, DESERT1, sat(0.5 + 0.5 * mosaic(g.m, 30000.0, 3))), straw, sat((rain - 0.6 * dry) / (0.4 * dry)))
		: mix(straw, mix(LUSH0, LUSH1, warm), pow(sat((rain - dry) / (1.6 * grass - dry)), 1.2));
	c = mix(c, LUSH1, 0.4 * riparian(g));
	if (g.arid > 0.0) {
		// Deserts (WG-034): dunes, stony plains, the pale gravel of dry riverbeds, and salt where their water dries up.
		// Its dust colours the country around.
		vec3 dune = mix(DUNE0, DUNE1, smoothstep(0.35, 0.7, vnoise(g.m / 150000.0, 45)));
		c = mix(c, dune, max(0.4 * g.arid, g.sand));
		float wash = g.wash + 1.5 * mosaic(g.m, 400.0, 46);
		c = mix(c, vec3(0.82, 0.73, 0.57), 0.7 * g.arid * (1.0 - sm((wash - 1.0) / 2.5)));
		float pan = (1.0 - sm((g.slope - 0.006) / 0.01)) * (1.0 - sm((wash - 5.0) / 3.0)) * sm(4.0 * mosaic(g.m, 40000.0, 47) - 0.3);
		pan = max(pan, 1.0 - sm(0.5 * g.metres + 1.0)); // basins below the sea's level
		c = mix(c, SALT, 0.85 * g.arid * pan);
	}
	c = mix(c, FEN, marsh(g));
	// Above the treeline (RENDER-012): alpine meadow, then scree towards the snowline.
	c = mix(TUNDRA, c, sat((g.t - 0.5 + 2.0 * mosaic(g.m, 2000.0, 60)) / 3.0));
	float stony = sat((-3.0 - g.t + 2.0 * mosaic(g.m, 1500.0, 70) - g.hollow) / 3.0);
	bare = max(stony, sat((dry - rain) / (0.4 * dry)));
	return mix(c, SCREE, stony);
}

// The canopy from afar: dark conifers in the cold, broadleaf green, tropical, and olive where it is dry; stands of
// different trees show as lighter, darker, yellower and bluer patches.
vec3 canopyColour(Ground g) {
	float grass = grassLimit(g.t);
	float stand = mosaic(g.m, 12000.0, 90);
	vec3 c = mix(FOREST0, FOREST1, sat((g.t - 1.0) / 6.0 + 0.4 * stand));
	c = mix(c, FOREST2, sat((g.t - 16.0) / 5.0));
	c = mix(c, FOREST3, sat(1.0 - (g.rain - grass) / (0.5 * grass)) * sat((g.t - 10.0) / 6.0));
	c = mix(c, BUSH, 0.8 * g.arid * sm((g.hand - 2.0) / 6.0));
	// Rich and dark down by the brooks, thinner and yellower up on the dry spurs.
	c *= mix(vec3(0.9, 0.95, 1.0), vec3(1.16, 1.07, 0.92), sm((g.hand - 5.0) / 120.0));
	return c * (1.0 + 0.32 * mosaic(g.m, 5000.0, 110)) * (1.0 + 0.2 * stand * vec3(1.0, 0.45, -0.3));
}

// Crowns seen from afar: single trees while a pixel can show them, clumps and stands of them as it grows. Turns 'wood',
// the share of the ground they cover, into covered or bare for each, and returns how they catch the light; 'kind' tells
// single trees apart (-1 to 1).
float crowns(vec2 w, inout float wood, out float kind) {
	float share = wood, tone = 1.0;
	kind = 0.0;
	mat2 turn = mat2(1.0);
	w += 5.0 * vec2(noiseAt(w, 32.0), noiseAt(w + 31.0, 32.0));
	for (float s = 365.6; s > 7.0; s /= 2.6) {
		turn = mat2(0.8, 0.6, -0.6, 0.8) * turn; // so the rows of cells never line up
		float seen = resolved(s);
		if (seen <= 0.0) break;
		vec4 q = cells(turn * w / s);
		bool tree = s < 10.0;
		float here = smoothstep(0.42, 0.58, share + 0.5 * q.w * (tree ? 1.0 : 0.5));
		if (tree) here *= max(1.0 - smoothstep(0.4, 0.55, length(q.yz)), smoothstep(0.7, 0.9, share));
		wood = mix(wood, here, seen);
		if (tree) kind = seen * q.w;
		else seen *= 0.4 * (1.0 - smoothstep(12.0, 40.0, s / mpp));
		tone *= (1.0 - 0.9 * seen * dot(q.yz, turn * SUN.xy)) * (1.0 - 0.45 * seen * (1.0 - smoothstep(0.0, 0.3, q.x))) * (1.0 + 0.16 * seen * q.w);
	}
	return tone;
}

// Land colour, unlit; what it is made of (rock, stones and sand, turf, snow) for the close-up; its texture's shading.
vec3 landColour(Ground g, out vec4 matter, out float shade) {
	float mangal = mangrove(g);
	bool beach = abs(g.metres - 1.5) < 2.5 && g.hand > 4.0 && mangal < 0.5 && uPixel < 200.0;
	float t = sat((g.t + 5.0) / 30.0);
	float bare;
	vec3 c = grassland(g, bare);
	if (beach) c = t < 0.6 ? mix(SAND0, SAND1, t / 0.6) : mix(SAND1, SAND2, (t - 0.6) / 0.4);
	c = mix(c, MUD, mangal);
	// Light and dark, warm and cool patches down to a few metres.
	float patchy = mosaic(g.m, 700.0, 130) * (1.0 - 0.4 * g.arid) * (1.0 - 0.7 * g.sand);
	c *= 1.0 + (beach ? 0.06 : 0.15) * patchy;
	if (!beach) c = mix(c, c * vec3(1.08, 1.0, 0.86), sat(mosaic(g.m + 50.0, 300.0, 150)) * (1.0 - g.sand));
	// Beaches: wet sand below a wavering waterline, and a faint line of wrack where the high tide left it.
	float lapped = 1.0 - sm((g.metres - 0.5 - 0.4 * vnoise(g.m / 30.0, 16)) / 0.3);
	float wrack = 1.0 - sat(abs(g.metres - 1.7 - 0.5 * vnoise(g.m / 60.0, 17)) / 0.12);
	if (beach) c *= 1.0 - 0.2 * lapped - 0.12 * wrack * sat(1.0 - mpp / 3.0);
	// Gravel and wet earth along rivers.
	float gravel = (1.0 - sm((g.bank - 2.0) / 9.0 + 0.8 * mosaic(g.m, 60.0, 170))) * (1.0 - marsh(g));
	c = mix(c, vec3(0.5, 0.46, 0.38), 0.75 * gravel);

	// Bare rock on steep faces, sooner up high and on ridges, where it shows as crags through the turf; scree below it.
	// Coarser samples smooth slopes away, so they count for more.
	float steep = g.slope * (1.0 + 0.1 * log2(max(1.0, uPixel / 4.0))) + 0.22 * mosaic(g.m, 1200.0, 180) - 0.16 * g.hollow;
	float cold = sat((4.0 - g.t) / 7.0);
	float rock = sm((steep - 0.68 + 0.25 * cold) / 0.3) * sm((g.bank - 2.0) / 12.0) * (1.0 - g.sand); // river banks are earth
	float scree = sm((steep - 0.42 + 0.15 * cold) / 0.25) * (1.0 - rock) * (1.0 - g.sand) * (0.35 + 0.65 * cold);
	// What falls off the crags gathers in the hollows at their feet.
	scree = max(scree, (1.0 - rock) * sm(3.0 * g.hollow - 0.5) * sm((steep - 0.3 + 0.1 * cold) / 0.25) * sm((8.0 - g.t) / 6.0));
	c = mix(c, SCREE * mix(vec3(1.0), vec3(1.05, 0.98, 0.88), patchy), scree);
	// The country's stone: grey limestone, tan sandstone, dark basalt, in regions; bedded in bands that waver.
	float region = mosaic(g.m, 60000.0, 200);
	vec3 stone = mix(mix(ROCK, ROCK1, sm((region - 0.02) / 0.2)), ROCK2, sm((-0.08 - region) / 0.2));
	float beds = 0.0;
	for (float bed = 160.0; bed > 40.0; bed *= 0.4)
		beds += sin(6.2831853 * (g.metres / bed + 1.5 * vnoise(g.m / (12.0 * bed), 19))) * smoothstep(8.0, 20.0, bed / (mpp * max(g.slope, 0.3)));
	stone = mix(stone, REDROCK, 0.85 * g.arid * sm((g.t + 2.0) / 6.0));
	stone *= 1.0 + 0.1 * (1.0 + g.arid) * beds * sat(0.2 + 2.0 * mosaic(g.m, 5000.0, 205)) + 0.35 * mosaic(g.m, 400.0, 210);
	c = mix(c, stone, rock);
	c = mix(c, c * 0.6 + TUNDRA * 0.3, 0.5 * scree * sat(mosaic(g.m, 90.0, 230)));

	float open = canopy(g, beach, mangal);
	float wood = cover(g.m, g.hand, open);
	// Woods grow up the gullies between the crags of grassy hills, where the tile is too coarse to show each tree.
	wood = max(wood, 0.7 * sat(3.0 * g.hollow - 0.8) * sm((g.t - 2.0) / 3.0) * sm((g.rain - 0.7 * grassLimit(g.t)) / 250.0) * smoothstep(6.0, 30.0, uPixel) * (1.0 - g.snow));
	bool trees = uTrees > 0.5;
	shade = 1.0;
	if (open > 0.0 || wood > 0.0) {
		// A wood stands above the meadows: its sunward edge is bright, and its shadow falls to the south-east.
		float reach = max(14.0, 1.5 * mpp);
		float sunward = cover(g.m - 0.7 * reach, g.hand, open);
		float edge = clamp(sunward - wood, -0.6, 0.6) * smoothstep(120.0, 20.0, mpp);
		shade *= 1.0 - (trees ? 0.15 : 0.55) * max(edge, 0.0) + 0.5 * max(-edge, 0.0);
		float crowned = sat(1.5 * wood);
		vec3 leaves = canopyColour(g);
		if (!trees) {
			float kind;
			float tone = crowns(g.w, crowned, kind);
			// Mixed woods in the warm: dark crowns among lime ones.
			leaves *= mix(vec3(1.0), vec3(1.0 + 0.32 * kind, 1.0 + 0.24 * kind, 1.0 + 0.05 * kind), sat((g.t - 8.0) / 18.0));
			shade *= mix(1.0, 1.15 * tone, crowned);
		}
		// From afar, crowns fill more of the ground than their share of it (they are wider than their spacing).
		c = trees ? mix(c, FLOOR, 0.85 * wood) : mix(c, leaves, crowned);
	}
	// Crowns, tufts and clods too small to draw one by one: a grain that is always a few pixels across.
	float grain = 0.0;
	for (float w = 64.0; w >= 2.0; w *= 0.5) grain += (1.0 - smoothstep(14.0, 40.0, w / mpp)) * seenNoise(g.w + w, w);
	shade *= 1.0 + 0.22 * (1.0 - g.snow) * (1.0 - 0.8 * g.sand) * grain;
	c = mix(c, SNOW * (1.0 + 0.05 * patchy), g.snow);
	float loose = max(beach ? 1.0 : bare, max(scree, gravel));
	matter = vec4(rock, loose, 1.0 - max(rock, loose), g.snow) * vec4(vec3(1.0 - g.snow), 1.0);
	return c;
}

// The sea or lake bed, unlit.
vec3 bedColour(Ground g, float weed) {
	float d = g.depth;
	vec3 c = d < 8.0 ? mix(BED0, BED8, d / 8.0) : d < 40.0 ? mix(BED8, BED40, (d - 8.0) / 32.0)
		: mix(BED40, BED200, sat((d - 40.0) / 160.0));
	// Coral heads and sand channels in warm shallow seas.
	float reef = sat((-6.0 + 6.5 * g.line / 1000.0 - 21.0) / 2.0) * (1.0 - sat((d - 20.0) / 20.0));
	if (reef > 0.0) {
		float fine = 1.0 - sat((mpp - 2.0) / 10.0);
		float spots = sat((0.6 * vnoise(vec2(g.m.x + 0.6 * g.m.y, g.m.y - 0.6 * g.m.x) / 16.0, 5)
			+ 0.4 * vnoise(g.m / 5.3, 13) - 0.42) / 0.2) * fine + 0.5 * (1.0 - fine);
		vec3 coral = mix(mix(CORAL0, CORAL1, vnoise(g.m / 40.0, 6)), CORAL2, vnoise(g.m / 9.0, 8) * 0.5);
		c = mix(c, coral, reef * spots * 0.8);
	}
	// Lakes: stones and silt, with weed on the shelf.
	vec3 lake = LAKEBED * (1.0 + 0.35 * mosaic(g.m, 200.0, 320));
	return mix(c, mix(lake, WEED, weed), g.lake);
}

// Streaks drawn out along winding currents, -1 to 1: smooth noise, bent by broader noise, down to a few pixels.
float currents(vec2 m) {
	m += 26000.0 * (vec2(vnoise(m / 45000.0, 332), vnoise(m / 45000.0, 333)) - 0.5);
	m += 7000.0 * (vec2(vnoise(m / 14000.0, 330), vnoise(m / 14000.0, 331)) - 0.5);
	m = vec2(dot(m, WIND), 2.5 * dot(m, vec2(-WIND.y, WIND.x)));
	float sum = 0.0, strength = 1.1;
	for (float w = 18000.0; w > 40.0; w *= 0.37) {
		sum += strength * smoothstep(3.0, 9.0, w / mpp / 2.5) * (vnoise(m / w, 300) - 0.5);
		strength *= 0.68;
	}
	return clamp(sum, -1.0, 1.0);
}

// The sea up a river's mouth and in the lagoons of its delta: thick with silt, and calm.
float silty(Ground g) { return g.water * (1.0 - g.lake) * sat(1.0 - g.hand / 100.0); }

// Water as seen from above (RENDER-020): the bed through the shallows, then the shelf's tint, then the depths. Depths run
// from a paddle to a kilometre, so they darken by the doubling; and shallows widen as pixels grow, as relief steepens,
// so shores read from afar. A lake takes its colour from its country: milky turquoise under the snows, brown with peat
// in cold wet lowlands, green with algae in the warm, else clear blue.
vec3 waterColour(Ground g) {
	float d = g.depth * g.depth / (g.depth + 10.0 * sqrt(mpp));
	float drift = currents(g.m);
	float region = 2.0 * vnoise(g.m / 200000.0, 340) - 1.0;
	float ice = sat((5.0 - g.t) / 5.0);
	float peat = (1.0 - ice) * sat((12.0 - g.t) / 5.0) * sat((g.rain - 700.0) / 500.0 + region);
	float algae = sat((g.t - 13.0) / 9.0 + 0.7 * region);
	vec3 shelf = mix(mix(mix(CLEAR0, ALGAE0, algae), PEAT0, peat), ICE0, ice);
	vec3 deep = mix(mix(mix(CLEAR1, ALGAE1, algae), PEAT1, peat), ICE1, ice);
	vec3 clarity = mix(mix(vec3(2.0, 5.0, 6.0), vec3(1.2, 2.2, 1.6), max(algae, peat)), vec3(0.8, 1.6, 1.8), ice);
	float warm = sat((g.t - 8.0) / 14.0);
	shelf = mix(mix(SHELF0, SHELF1, warm), shelf, g.lake);
	deep = mix(mix(OCEAN0, OCEAN1, warm), deep, g.lake);
	clarity = mix(vec3(2.5, 9.0, 18.0), clarity, g.lake);
	// Currents carry the shelf's silt out over the depths.
	float down = sat(log2(1.0 + d / 5.0) / 6.5 - mix(0.07, 0.16, g.lake) * drift);
	vec3 body = mix(shelf, deep, down) * (1.0 + 0.08 * drift);
	float weed = g.lake * (1.0 - ice) * smoothstep(0.05, 0.3, mosaic(g.m, 260.0, 350) + 0.1) * sat(d / 0.8) * (1.0 - sat((d - 5.0) / 4.0));
	vec3 c = mix(body, bedColour(g, weed), exp(-d / clarity));
	return mix(c, SILT * (1.0 + 0.3 * drift), 0.95 * silty(g));
}

void main() {
	mpp = 0.5 * uPixel; // two painted pixels to a height sample
	Ground g = ground();
	float shade = 1.0;
	outMatter = vec4(0.0, 1.0, 0.0, 0.0);
	vec3 c = vec3(0.0);
	if (g.water < 0.999) {
		// On wide views, low hills are drawn less steep than mountains, or they would drown the ranges.
		float steeper = exaggeration() * mix(1.0, mix(0.45, 1.1, sm(g.metres / 1500.0)), smoothstep(60.0, 600.0, mpp));
		float facing = dot(normalize(vec3(-g.grad * steeper, 1.0)), SUN);
		c = lit(landColour(g, outMatter, shade) * shade, daylight(facing, 1.0 - g.shadow, g.sky));
	}
	if (g.water > 0.001) c = mix(c, waterColour(g) * (1.0 - 0.3 * g.shadow), g.water);
	// Bright snow rolls off instead of burning out.
	c = min(c, 0.82) + 0.16 * (1.0 - exp(-max(c - 0.82, 0.0) / 0.16));
	outColour = vec4(c, 1.0 - silty(g) - g.sand); // the alpha: at sea its surf, on land its share free of sand
}
`;

/** What a tile's mesh draws: part of a tile, morphing from an older coarser one while it is new. */
const patchVertex = /* glsl */ `
precision highp float;
precision highp int;
in vec3 aGrid; // across and down the patch, 0 to 1; 1 on the skirt that hides cracks between tiles
uniform sampler2D uElev;
uniform sampler2D uElevOld;
uniform vec4 uPatch;  // east, south (metres from the point looked at) and width of the patch; the tile's pixel, metres
uniform vec3 uRect;   // the patch in its tile: corner and width, 0 to 1
uniform vec3 uRectOld; // the tile in the older tile
uniform float uFade;  // 0 all older tile .. 1 all this one
uniform float uFoot;  // where the map ends, down the tile
out vec2 vUV;
out vec2 vRise; // of the ground, east and south
${heightLibrary}
${placeLibrary}
void main() {
	vUV = uRect.xy + aGrid.xy * uRect.z;
	float down = min(vUV.y, uFoot);
	vec2 p = uPatch.xy + vec2(aGrid.x, (down - uRect.y) / uRect.z) * uPatch.z;
	vUV.y = down;
	float h = heightAt(uElev, vUV);
	if (uFade < 1.0) h = mix(heightAt(uElevOld, uRectOld.xy + vUV * uRectOld.z), h, uFade);
	vec2 d = vec2(max(uRect.z / 32.0, 1.0 / 256.0), 0.0);
	vRise = vec2(heightAt(uElev, vUV + d) - heightAt(uElev, vUV - d), heightAt(uElev, vUV + d.yx) - heightAt(uElev, vUV - d.yx)) / (512.0 * d.x * uPatch.w);
	gl_Position = place(p, h - aGrid.z * (6.0 * uPatch.w + 2.0));
#ifdef SEA
	gl_Position = lifted(gl_Position, uPatch.w * uLift); // over the bed, also where tiles meet
#endif
}
`;

/** Side of the texture of rock, pixels. */
const ROCK_SIDE = 1024;

const landFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
out vec4 outColour;
uniform sampler2D uPaint;
uniform sampler2D uPaintOld;
uniform sampler2D uMatter;
uniform vec3 uRectOld;
uniform float uFade;
uniform float uMpp;
uniform float uClose; // 1 on the finest tiles, which carry what the ground is made of
in vec2 vRise;
uniform sampler2D uRock;
uniform vec2 uWave;
uniform vec4 uPatch;
${library}
${cellLibrary()}
${airLibrary}
${treeLibrary}

// The ground's grain from about a metre a pixel inwards (RENDER-015), as a slope to light and a tone.
vec3 closeUp(vec3 c, vec4 k, vec2 w) {
	vec2 bump = vec2(0.0);
	float tone = 1.0;
	if (k.g > 0.02) {
		// Stones and shingle of a few sizes, scattered over grit and sand.
		for (float s = 0.9; s > 0.08; s *= 0.45) {
			float seen = resolved(s) * k.g;
			if (seen <= 0.0) break;
			vec4 q = cells(w / s);
			float r = 0.16 + 0.24 * fract(q.w * 9.7);
			float stone = step(0.1, q.w) * (1.0 - smoothstep(0.75 * r, r, length(q.yz)));
			bump += seen * stone * 1.6 * q.yz / r * 0.5;
			tone *= 1.0 + seen * stone * 0.3 * (q.w - 0.4);
		}
		tone *= 1.0 + k.g * 0.3 * (seenNoise(w, 0.25) + seenNoise(w, 1.0));
	}
	if (k.b > 0.02) {
		// Turf: tussocks, then blades combed by the wind, bare earth between them, flowers in the green.
		for (float s = 4.0; s > 0.2; s *= 0.5) bump += k.b * 0.9 * vec2(seenNoise(w, s), seenNoise(w + 47.0, s));
		float lean = 0.8 * noiseAt(w, 8.0);
		vec2 along = vec2(cos(lean + 0.4), sin(lean + 0.4));
		vec2 blade = vec2(dot(w, along) * 0.22, dot(w, vec2(-along.y, along.x)));
		tone *= 1.0 + k.b * (0.7 * seenNoise(blade, 0.25) + 0.7 * seenNoise(blade + 9.0, 0.125) + 0.35 * seenNoise(w, 1.0));
		float green = smoothstep(0.02, 0.09, c.g - c.r);
		c = mix(c, c * vec3(1.18, 1.12, 0.85), k.b * 0.6 * smoothstep(0.05, 0.4, noiseAt(w + 5.0, 2.0)) * resolved(2.0));
		vec4 q = cells(w / 0.7);
		float size = 0.3 + 0.35 * fract(q.w * 7.3);
		float tuft = step(-0.35, q.w) * (1.0 - smoothstep(0.3 * size, size, length(q.yz))) * resolved(0.7) * k.b;
		bump += 0.9 * tuft * q.yz;
		tone *= 1.0 + tuft * (0.18 + 0.2 * q.w) - 0.06 * resolved(0.7) * k.b;
		vec2 i = floor(w / 0.8);
		vec2 h = hash22(i);
		float bloom = green * k.b * step(0.55, h.x) * smoothstep(0.1, 0.35, noiseAt(w, 16.0)) * resolved(0.4);
		float petal = smoothstep(0.1, 0.05, length(w / 0.8 - i - 0.5 - 0.35 * h.yx));
		c = mix(c, h.y > 0.3 ? vec3(0.92, 0.88, 0.7) : h.y > -0.3 ? vec3(0.9, 0.75, 0.22) : vec3(0.62, 0.45, 0.75), bloom * petal);
	}
	if (k.a > 0.02) {
		// Snow: wind-packed ripples and drifts.
		vec2 across = vec2(dot(w, vec2(0.92, 0.39)), 0.3 * dot(w, vec2(-0.39, 0.92)));
		for (float s = 8.0; s > 0.3; s *= 0.5) bump += k.a * 0.22 * vec2(0.92, 0.39) * seenNoise(across, s);
	}
	return c * tone * (1.0 + 0.62 * dot(bump, SUN.xy));
}

// How rock catches the light at p on its face (metres), from rockFragment's blocks: a few to a few dozen pixels large, at
// any distance.
float facets(vec2 p, float pixel) {
	float level = 0.5 * log2(300.0 * pixel), near = exp2(2.0 * floor(level)), t = smoothstep(0.35, 0.65, fract(level));
	float lod = log2(${ROCK_SIDE}.0 * pixel / near);
	float light = -0.5;
	if (t < 1.0) light += (1.0 - t) * textureLod(uRock, p / near, lod).r;
	if (t > 0.0) light += t * textureLod(uRock, 0.25 * p / near + 0.37, lod - 2.0).r;
	return light / sqrt(1.0 - 2.0 * t * (1.0 - t));
}

// Bare rock, drawn on the face itself: on level ground over east and south, on walls over height and east or south. In a
// tilted view the paint, made from above, is stretched down the walls, so only its broad colour is taken there.
vec3 rock(vec3 c, float firm, float bare, vec2 w) {
	float wall = firm * smoothstep(0.65, 0.9, length(vRise));
	if (vView.z < 0.96 * length(vView) && mpp < 90.0 && wall > 0.0) {
		c = mix(c, textureLod(uPaint, vUV, 3.5).rgb, 0.9 * wall);
		bare = max(bare, wall * (1.0 - smoothstep(0.0, 0.06, c.g - max(c.r, c.b))) * (1.0 - smoothstep(0.6, 0.8, c.b)));
	}
	if (bare < 0.02) return c;
	float east = smoothstep(0.4, 0.6, vRise.x * vRise.x / dot(vRise, vRise));
	// Metres a pixel covers on the face, by how squarely it meets the eye.
	float squarely = dot(normalize(vec3(-vRise, 1.0)), normalize(vView));
	float pixel = uMpp * vAway / sqrt(max(squarely, 0.15));
	float light = 0.0;
	if (wall < 1.0) light += (1.0 - wall) * facets(w, pixel);
	if (wall * east > 0.0) light += wall * east * facets(vec2(w.y, 0.7 * vHigh), pixel);
	if (wall * east < wall) light += wall * (1.0 - east) * facets(vec2(w.x, 0.7 * vHigh), pixel);
	return c * (1.0 + 1.2 * bare * light);
}

void main() {
	mpp = vMpp;
	vec4 paint = texture(uPaint, vUV);
	vec3 c = paint.rgb;
	// Beyond the drawn trees, the coarser tile's painted woods.
	float mine = uFade * mix(1.0, treesHere(mpp), uClose);
	if (mine < 1.0) c = mix(texture(uPaintOld, uRectOld.xy + vUV * uRectOld.z).rgb, c, mine);
	vec2 w = uWave + vUV * 256.0 * uPatch.w;
	vec4 matter = uClose * texture(uMatter, vUV);
	c = rock(c, paint.a, matter.r * (1.0 - smoothstep(0.7, 1.6, mpp)), w);
	float close = uClose * (1.0 - smoothstep(0.35, 0.9, mpp));
	if (close > 0.0) c = closeUp(c, close * matter, w);
	c *= clouds(w);
	outColour = vec4(air(c, uMpp), 1.0);
}
`;

// The sea and lakes, over the land (and the rivers running into them).
const seaFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
out vec4 outColour;
uniform sampler2D uWet;
uniform sampler2D uPaint; // the water as it looks when flat; how much surf reaches it
uniform vec2 uWave;
uniform vec4 uPatch;
uniform float uMpp;
${library}
${airLibrary}
${waveSum(waveTable())}
void main() {
	mpp = vMpp;
	view = normalize(vView);
	vec4 wet = texture(uWet, vUV);
	float water = smoothstep(0.3, 0.7, wet.r + wet.g);
	if (water < 0.004) discard;
	float lake = wet.g / max(wet.r + wet.g, 0.001);
	float depth = wet.b * wet.b * 1250.0;
	vec2 m = uWave + vUV * 256.0 * uPatch.w;

	// Wind: drifting slicks on the sea, gusts (cat's paws) sweeping across lakes.
	float slick = (1.0 - lake) * (seenNoise(m + WIND * uDrift, 8192.0) + 0.5 * seenNoise(m + WIND * uDrift * 1.4, 4096.0));
	float gust = mpp > 104.0 ? 0.8 : 0.3 + 1.1 * clamp(noiseAt(m - WIND * uTime * 5.0, 512.0) + noiseAt(m - WIND * uDrift, 4096.0) + 0.5, 0.0, 1.0);
	float hidden;
	vec2 slope = waveSlope(m, lake, gust, hidden);
	vec3 n = normalize(vec3(-slope, 1.0));
	float roughness = 0.0012 + hidden * (1.0 + 0.5 * slick);

	vec4 paint = texture(uPaint, vUV);
	vec3 body = paint.rgb;
	if (depth < 9.0) body *= 1.0 + 0.9 * caustics(m) * exp(-depth / 3.0) * (1.0 - 0.6 * lake);
	vec3 colour = shadeWater(body, n, roughness) * (1.0 + 0.05 * slick);
	// Water roughened by waves too small to draw reflects more sky: gusts read as drifting lighter patches.
	colour = mix(colour, SKY, clamp(hidden * 6.0, 0.0, 0.14));

	// Shore: the water's edge laps up and down the beach; on the sea, breaking waves roll in over the shallows.
	// Both scale with the pixel size (up to 8x) so they stay visible and moving when zoomed out.
	float grow = clamp(mpp / 1.5, 1.0, 8.0);
	float foam = 0.0;
	if (depth < 3.5 * grow) {
		float lap = (0.2 + 0.14 * sin(uTime * 0.9 + noiseAt(m, 64.0) * 7.0)) * (1.0 - 0.55 * lake) * grow;
		foam = smoothstep(lap, 0.0, depth) * (1.0 - 0.4 * lake);
		float b = fract(depth / (1.1 * grow) + uTime / 6.0 + noiseAt(m, 128.0) * 1.5);
		float tail = clamp(1.0 - (b - 0.7) / 0.3, 0.0, 1.0);
		foam += smoothstep(0.64, 0.7, b) * tail * tail * smoothstep(3.5 * grow, 0.4, depth) * (1.0 - lake);
		// Only near the shore, judged from how fast the bed falls: wide shoals lie calm.
		vec2 e = vec2(2.0 / 256.0, 0.0);
		vec2 deeper = vec2(texture(uWet, vUV + e).b, texture(uWet, vUV + e.yx).b);
		float fall = length(deeper * deeper * 1250.0 - depth) / (2.0 * uPatch.w);
		foam *= smoothstep(2.0, 1.0, depth / max(fall, 1e-6) / max(2.0 * mpp, 40.0));
	}
	// Whitecaps where the waves steepen enough to break (open sea only).
	foam += smoothstep(0.25, 0.36, length(slope)) * (1.0 - lake);
	foam *= paint.a;
	if (foam > 0.0) colour = mix(colour, FOAM, 0.9 * clamp(foam * foamTexture(m), 0.0, 1.0));
	outColour = vec4(air(colour * clouds(m), uMpp), 1.0) * water;
}
`;

const material = (
	vertexShader: string,
	fragmentShader: string,
	uniforms: Record<string, IUniform>,
	options = {}
) =>
	new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms, ...options });

/** Uniforms of one patch, set by TileLayer for each draw; land and sea share them. */
export const patchUniforms = (shared: Shared) => ({
	...shared,
	uElev: { value: null as DataTexture | null },
	uElevOld: { value: null as DataTexture | null },
	uWet: { value: null as DataTexture | null },
	uPaint: { value: null as unknown },
	uPaintOld: { value: null as unknown },
	uMatter: { value: null as unknown },
	uPatch: { value: [0, 0, 0, 0] },
	uRect: { value: [0, 0, 1] },
	uRectOld: { value: [0, 0, 1] },
	uFade: { value: 1 },
	uFoot: { value: 1 },
	uClose: { value: 0 },
	uWave: { value: [0, 0] }
});

/** The land's and the sea's materials for one patch. */
export const patchMaterials = (uniforms: ReturnType<typeof patchUniforms>) =>
	[
		material(patchVertex, landFragment, uniforms, { side: 2 }),
		material(patchVertex, seaFragment, uniforms, {
			defines: { SEA: '' },
			transparent: true,
			premultipliedAlpha: true,
			blending: 1,
			depthWrite: false
		})
	] as const;

/** Blocks of rock within blocks, each a flat face tilted its own way, as light and dark: a tile that repeats. */
const rockFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
out vec4 outColour;
float wrap;
${library}
${cellLibrary('mod(i + o, wrap)')}
void main() {
	float sum = 0.0;
	for (int k = 0; k < 6; k++) {
		wrap = floor(6.0 * pow(2.2, float(k)));
		float bends = floor(0.7 * wrap);
		vec2 bend = vec2(pnoise(vUV * bends, bends), pnoise(vUV * bends + 0.5, bends));
		vec4 q = cells(vUV * wrap + 0.3 * bend);
		sum += 0.9 * q.w - 1.1 * dot(q.yz, vec2(0.7, -0.7)) * (0.5 + 0.5 * fract(q.w * 5.3));
	}
	outColour = vec4(0.5 + 0.2 * sum);
}
`;

/** The texture of rock (rockFragment), once `material` is drawn into it. */
export function rockTexture(): { target: WebGLRenderTarget; material: RawShaderMaterial } {
	const target = new WebGLRenderTarget(ROCK_SIDE, ROCK_SIDE, {
		format: RedFormat,
		depthBuffer: false,
		generateMipmaps: true,
		minFilter: LinearMipmapLinearFilter,
		wrapS: RepeatWrapping,
		wrapT: RepeatWrapping
	});
	return { target, material: material(paintVertex, rockFragment, {}, { depthTest: false }) };
}

/** Paints tiles: draw a full-screen triangle with it into the target tileTextures made. */
export const paintMaterial = () =>
	material(
		paintVertex,
		paintFragment,
		{
			uElev: { value: null },
			uWet: { value: null },
			uNear: { value: null },
			uPixel: { value: 1 },
			uTrees: { value: 0 },
			uCorner: { value: [0, 0] },
			uWave: { value: [0, 0] },
			uSnowline: { value: [0, 0] },
			uTime: { value: 0 },
			uDrift: { value: 0 },
			uFlow: { value: 0 },
			uMpp: { value: 1 }
		},
		{ depthTest: false, depthWrite: false }
	);

/** A tile's fields as textures, and the picture painted from them. */
export interface TileTextures {
	elev: DataTexture;
	wet: DataTexture;
	/** Only for painting: dropped from the graphics card once that is done. */
	near: DataTexture;
	/** Colour, and on the finest tiles what the ground is made of (rock, stones, turf, snow). */
	paint: WebGLRenderTarget;
}

function data(
	pixels: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>,
	size: number,
	format: PixelFormat,
	type: TextureDataType
): DataTexture {
	const texture = new DataTexture(pixels, size, size, format, type);
	if (type !== FloatType) texture.magFilter = texture.minFilter = LinearFilter;
	texture.needsUpdate = true;
	return texture;
}

/** A tile's textures; its picture is still to be painted. */
export function tileTextures(tile: Prepared, size: number): TileTextures {
	const paint = new WebGLRenderTarget(PAINT, PAINT, {
		count: tile.trees ? 2 : 1,
		depthBuffer: false,
		generateMipmaps: true,
		minFilter: LinearMipmapLinearFilter,
		anisotropy: 4
	});
	return {
		elev: data(tile.elevation, size + 2 * BORDER, RedFormat, FloatType),
		wet: data(tile.wet, size, RGBAFormat, UnsignedByteType),
		near: data(tile.near, size, RGBAFormat, UnsignedByteType),
		paint
	};
}

/** Points a paintMaterial at tile (z, x, y). */
export function aimPaint(
	paint: RawShaderMaterial,
	textures: TileTextures,
	map: MapInfo,
	z: number,
	x: number,
	y: number
): void {
	const size = map.width / 2 ** z;
	const metres = map.kilometresPerUnit * 1000;
	const pixel = (size / map.tileSize) * metres;
	const u = paint.uniforms;
	u.uElev.value = textures.elev;
	u.uWet.value = textures.wet;
	u.uNear.value = textures.near;
	u.uPixel.value = pixel;
	u.uTrees.value = pixel < TREE_PIXEL ? 1 : 0;
	u.uCorner.value = [x * size * metres, y * size * metres];
	u.uWave.value = wave(x * size * metres, y * size * metres);
	u.uSnowline.value = [snowline(map, y * size), snowline(map, (y + 1) * size)];
}

/** A corner reduced modulo PERIOD in double precision. */
export const wave = (x: number, y: number) => [x % PERIOD, y % PERIOD];
