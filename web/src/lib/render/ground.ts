import type { MapInfo } from '#lib/data/contract.ts';
import { LinearMipmapLinearFilter, RedFormat, RepeatWrapping, WebGLRenderTarget } from 'three';
import { picture, type Easel } from './easel.ts';
import { snowline, TREE_PIXEL, type Square } from './prepare.ts';
import { cellLibrary } from './cellular.ts';
import { seasonLibrary } from './seasons.ts';
import { tonesLibrary } from './masonry.ts';
import { stoneLibrary } from './rock.ts';
import { heightLibrary, sunAt, type Shared } from './space.ts';
import { BORDER } from '#lib/data/tiles.ts';
import type { TileTextures } from './terrain.ts';
import { pastLibrary } from './past.ts';
import { COUPES, GROVES } from './vegetation.ts';
import { library, wrapped } from './water.ts';

/*
 * How the ground looks. Each tile's colour is painted once, when it arrives, into a texture of its own (RENDER-004,
 * D-034): ground for its climate, forest as canopy, rock, snow, sand and mangrove mud, the bed under water, light and
 * shade. Because it is painted once it can afford noise at every scale from 60 km down to a pixel, so there is
 * something to see at every zoom (RENDER-014). Drawing a frame then costs one texture read a pixel, plus, right down at
 * the ground, the grain of what it is made of (RENDER-015). The hash, noise and tree cover are vegetation.ts's, ported
 * exactly, so the forest floor lies where plantTrees puts the trees: change both together.
 */

const vec3 = (c: number) =>
	`vec3(${[16, 8, 0].map((s) => (((c >> s) & 255) / 255).toFixed(4)).join(', ')})`;

// Realistic colours (D-017, D-022), led by climate: grass from straw to lush with rain, desert sand, tundra and scree
// above the treeline, forest by its trees; rock on steep slopes and snow above the snowline. Under water, the bed the
// water shader looks through: sand in the shallows, then silt, darker with depth, and coral in warm shallow seas.
const colours = Object.entries({
	SNOW: 0xe9edf2,
	SCREE: 0x9d9a93,
	TUNDRA: 0x7f845c,
	DESERT0: 0xcdb489, // sand, stony ground
	DESERT1: 0xb99d78,
	DUNE0: 0xdcc08c,
	DUNE1: 0xc99865,
	SALT: 0xe8e2d6,
	STRAW0: 0xa09b72, // cool steppe, warm savanna
	STRAW1: 0xb5a67a,
	LUSH0: 0x6a874c, // cool meadow, tropical grass
	LUSH1: 0x63843f,
	FEN: 0x5b6a42,
	SAND0: 0xb8ae96, // cold gravel, temperate, tropical
	SAND1: 0xd6c79c,
	SAND2: 0xe7dcb8,
	MUD: 0x5f5a45,
	SEDGE: 0x6c7c41, // on tidal flats
	FLOOR: 0x36422a, // the shaded ground between trees
	FOREST0: 0x26392a, // canopy from afar (matched to the drawn forest close up): conifer, broadleaf, tropical, dry
	FOREST1: 0x384f28,
	FOREST2: 0x344c26,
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

const glslTable = (name: string, rows: readonly (readonly number[])[]) =>
	`const vec3 ${name}[${rows.length}] = vec3[](${rows.map((r) => `vec3(${r.map((v) => v.toFixed(4)).join(', ')})`).join(', ')});`;

/** Five octaves of noise that repeat, the longest wave 64 texels long. */
const mosaicFragment = /* glsl */ `
precision highp float;
in vec2 vUV;
out vec4 outColour;
${library}
void main() {
	float sum = 0.5, strength = 0.51;
	for (int k = 0; k < 5; k++) {
		float waves = k == 0 ? 16.0 : k == 1 ? 34.0 : k == 2 ? 73.0 : k == 3 ? 155.0 : 330.0;
		sum += strength * pnoise(vUV * waves + 7.3 * float(k), waves);
		strength *= 0.88;
	}
	outColour = vec4(sum);
}
`;

const TOWNS = 6; // the most a tile tells apart
const paintFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
layout(location = 0) out vec4 outColour;
layout(location = 1) out vec4 outMatter;
layout(location = 2) out vec4 outSward; // what grows on it: rg across its rows, or 1 both where it is cobbled, b its height / 1.6 m, a whether it stands in rows: 1, or was sown at all: 0.3
uniform sampler2D uElev; // heights, metres, border included; over water, its surface
uniform sampler2D uWet;  // r ocean, g lake (0 or 1), b sqrt(depth / 1250 m) (on land: blown sand), a rain / 16 mm
uniform sampler2D uNear; // r metres above drainage, g decimetres from a river's water (255: far), b shadow of the hills, a sky seen
uniform sampler2D uUsed; // r how much people use the land (0 wild .. 0.7 all fields .. 1 built up), g 8ths of 8 pixels from a road, b depth of glacier ice / 510 m + 50 / 255, a rank of the place whose land it is
uniform sampler2D uFoliage;
uniform sampler2D uMosaic;
${pastLibrary}
uniform vec2 uBounds;    // width and height of the map, metres
uniform float uWild;     // 1 to paint the land as it was before people
uniform float uPixel;    // metres per height sample
uniform float uTrees;    // 1 on tiles that draw trees
uniform vec2 uCorner;    // the tile's corner, metres
uniform vec2 uWave;      // the corner modulo PERIOD, for the water library's periodic noise
uniform vec4 uTowns[${TOWNS}]; // where towns lie, metres from the corner, and what their roofs and walls are made of; roofs below 0: none
uniform vec2 uLine;      // the snowline at the tile's top and bottom edge, m
${library}
${cellLibrary()}
${heightLibrary}
${seasonLibrary}
${stoneLibrary}
${tonesLibrary}
${colours}
${glslTable('GROVES', GROVES)}
${glslTable('COUPES', COUPES)}

float sm(float t) { float u = clamp(t, 0.0, 1.0); return u * u * (3.0 - 2.0 * u); }
float sat(float t) { return clamp(t, 0.0, 1.0); }

// cells.ts hash() as a fraction in [0, 1).
float hash(int a, int b, int c) {
	uint h = (uint(a) * 0x27d4eb2du) ^ (uint(b) * 0x165667b1u) ^ (uint(c) * 0x9e3779b1u);
	h = (h ^ (h >> 15u)) * 0x85ebca6bu;
	return float(h ^ (h >> 13u)) / 4294967296.0;
}

// vegetation.ts noise(): gradient noise around 0.5, roughly in [0, 1], on a unit lattice.
float vnoise(vec2 p, int salt) {
	vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	uvec4 h = (uint(int(i.x)) + uvec4(0u, 1u, 0u, 1u)) * 0x27d4eb2du ^ (uint(int(i.y)) + uvec4(0u, 0u, 1u, 1u)) * 0x165667b1u ^ uint(salt) * 0x9e3779b1u;
	h = (h ^ (h >> 15u)) * 0x85ebca6bu;
	h ^= h >> 13u;
	vec4 n = (vec4(h & 65535u) / 32768.0 - 1.0) * (f.x - vec4(0.0, 1.0, 0.0, 1.0)) + (vec4(h >> 16u) / 32768.0 - 1.0) * (f.y - vec4(0.0, 0.0, 1.0, 1.0));
	vec2 row = mix(n.xz, n.yw, u.x);
	return clamp(0.5 + 1.7 * mix(row.x, row.y, u.y), 0.0, 1.0);
}

// Noise at every wavelength from 'longest' down to what a pixel can hold, about -1 to 1, finer ones a little fainter:
// patchy however far in or out you look. Each read of the texture (mosaicFragment) holds five of them.
float mosaic(vec2 m, float longest, int salt) {
	float sum = 0.0, strength = 3.0;
	vec2 from = fract(float(salt) * vec2(0.618034, 0.754878));
	for (float w = longest; w > max(2.5 * mpp, 6.0); w *= 0.023, strength *= 0.53)
		sum += strength * (textureLod(uMosaic, fract(m / (16.0 * w) + from), max(log2(64.0 * mpp / w) + 0.4, 0.0)).r - 0.5);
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
	float now;    // mean temperature of this month, C
	float white;  // share of the ground under this season's snow
	float water;  // 0 land .. 1 sea or lake, smooth across the shore
	float lake;   // share of the water that is lake
	float depth;  // m
	float sand;   // share of the ground under blown sand
	float rubble; // the same of a glacier under rubble
	float arid;   // 0 where grass grows .. 1 desert
	float wash;   // m above the dry bed of its brook, in a desert
	float use;    // how much people use it: 0 wild .. 0.7 all fields .. 1 built up
	float farm;   // the same at the middle of its furlong, up to 0.7
	float waste;  // whether houses stood here not long ago, 0..1
	float road;   // pixels from a road, 8 at most
	float mined;  // 1 at a mine
	float paved;  // 1 where a realm has paved the roads between its towns
	float craft;  // how far its people have come: 0 wanderers .. 1 the high age
	float woods;  // share of its woods left standing, 0 to 1
	float ice;    // depth of the glacier, m; below 0 how far the ground stands above it
};

// Relief is drawn stronger as pixels grow (1x to 15 m a pixel, 6x from 540), so ranges read from afar.
float exaggeration() { return clamp(sqrt(mpp / 25.0), 1.0, 6.0); }

float height(vec2 uv) { return heightAt(uElev, uv); }

float dryLimit(float t) { return 250.0 + 12.0 * max(0.0, t); }

// Fields (ZOOM-005): the land of a village lies in a few great fields, each cut its own way into furlongs of long strips; a
// furlong is sown with one crop, or lies fallow, or is grazed (furlong() in vegetation.ts).
const float GREAT = 850.0, DEEP = 190.0; // metres across a great field and along a strip
struct Furlong {
	vec2 p;     // metres from the middle of its great field, along the rows and across
	vec2 in_;   // the same from its corner
	float wide, brink; // m; brink: to the edge of the great field
	float own;  // the great field's number, 0 to 1
	int id, row, column;
	float poor; // the share of its land a place must use for this to be a field
	vec2 aside; // the way to the spot where that is told, m
} plot;
Furlong furlong(vec2 m) {
	Furlong f;
	vec2 at = m / GREAT + 0.05 * vec2(vnoise(m / 256.0, 58), vnoise(m / 256.0, 59)), i = floor(at), best, here;
	float d1 = 9.0, d2 = 9.0;
	for (int k = 0; k < 9; k++) {
		vec2 c = i + vec2(k % 3 - 1, k / 3 - 1), r = c + 0.08 + 0.84 * vec2(hash(int(c.x), int(c.y), 63), hash(int(c.x), int(c.y), 64)) - at;
		float d = dot(r, r);
		if (d < d1) { d2 = d1; d1 = d; best = r; here = c; }
		else if (d < d2) d2 = d;
	}
	f.brink = 0.35 * GREAT * (sqrt(d2) - sqrt(d1));
	f.own = hash(int(here.x), int(here.y), 65);
	f.id = int(here.x) * 7 + int(here.y) * 1009;
	float turn = 6.2831853 * f.own;
	mat2 way = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
	f.p = way * best * GREAT;
	f.row = int(floor(f.p.y / DEEP));
	f.wide = 90.0 + 190.0 * hash(f.id, f.row, 53);
	float from = hash(f.id, f.row, 54);
	f.column = int(floor(f.p.x / f.wide + from));
	f.in_ = f.p - vec2((float(f.column) - from) * f.wide, float(f.row) * DEEP);
	// Told at its middle, so that farmland ends at the edge of a field; from afar at each spot.
	f.aside = (f.in_ - vec2(0.5 * f.wide, 0.5 * DEEP)) * way * step(3.0, DEEP / mpp);
	vec2 middle = f.aside == vec2(0.0) ? m : at * GREAT + f.aside;
	f.poor = 0.65 * vnoise(middle / 500.0, 50) + 0.35 * vnoise(middle / 170.0, 51);
	return f;
}

float rankAt(vec2 uv) { return 255.0 * texelFetch(uUsed, ivec2(clamp(uv, 0.0, 0.999) * 256.0), 0).a; }

Ground ground() {
	Ground g;
	vec2 span = vUV * 256.0 * uPixel;
	g.m = uCorner + span;
	g.w = uWave + span;
	// The height here and a sample away each way, from the twelve samples around.
	vec2 p = vUV * 256.0 + ${BORDER - 0.5}, f = fract(p);
	ivec2 at = ivec2(p);
	#define H(x, y) texelFetch(uElev, at + ivec2(x, y), 0).r
	vec2 up = vec2(H(0, -1), H(1, -1)), low = vec2(H(0, 2), H(1, 2));
	vec4 upper = vec4(H(-1, 0), H(0, 0), H(1, 0), H(2, 0)), lower = vec4(H(-1, 1), H(0, 1), H(1, 1), H(2, 1)), row = mix(upper, lower, f.y);
	vec2 beside = mix(row.xz, row.yw, f.x), above = mix(vec2(up.x, upper.y), vec2(up.y, upper.z), f.x), below = mix(vec2(lower.y, low.x), vec2(lower.z, low.y), f.x);
	g.metres = mix(row.y, row.z, f.x);
	vec2 ends = vec2(mix(above.x, above.y, f.y), mix(below.x, below.y, f.y));
	g.grad = vec2(beside.y - beside.x, ends.y - ends.x) / (2.0 * uPixel);
	g.slope = length(g.grad);
	// Hollows at two scales: how far the ground lies below the mean of points 1 and 6 samples away.
	vec2 d = vec2(6.0 / 256.0, 0.0);
	g.hollow = clamp(exaggeration() / uPixel * (beside.x + beside.y + ends.x + ends.y - 4.0 * g.metres
		+ 5.0 / 6.0 * (0.25 * (height(vUV + d) + height(vUV - d) + height(vUV + d.yx) + height(vUV - d.yx)) - g.metres)), -1.0, 1.0);
	g.line = mix(uLine.x, uLine.y, vUV.y);
	g.t = -6.0 + 6.5 * (g.line - max(0.0, g.metres)) / 1000.0;
	vec4 wet = texture(uWet, vUV);
	vec4 near = texture(uNear, vUV) * 255.0;
	// Rain is dithered over 2×2 blocks (TileExporter): averaged over a sample's width, the filter evens it out to 4 mm.
	vec2 half_ = vec2(0.5, -0.5) / 256.0;
	g.rain = 0.25 * (texture(uWet, vUV + half_.xx).a + texture(uWet, vUV + half_.xy).a + texture(uWet, vUV + half_.yx).a + texture(uWet, vUV + half_.yy).a) * 255.0 * 16.0;
	g.hand = near.r > 254.9 ? 1e9 : near.r * (0.4 + 1.2 * mix(0.5, vnoise(g.m / 130.0, 21), smoothstep(2.0, 5.0, 130.0 / mpp)));
	g.bank = near.g > 254.9 ? 1e9 : near.g / 10.0;
	g.shadow = near.b / 255.0;
	g.sky = near.a / 255.0;
	// Snow lies up to 500 m lower on shaded north faces, in patches near its line, gathers in hollows, and does not hold
	// on slopes over ~45 degrees, more or less, or on blown ridges.
	bool near_ = uSeason.y != 0.0 || g.metres > g.line - 1800.0;
	float patches = near_ ? 500.0 * mosaic(g.m, 3000.0, 14) + 350.0 * g.hollow : 0.0;
	float holds = near_ ? 1.0 - sm((g.slope + 0.3 * mosaic(g.m, 900.0, 30) - 0.8) / 0.3) : 0.0;
	g.snow = sat((g.metres - g.line + 150.0 + 500.0 * sat(g.grad.y) + patches) / 300.0) * holds;
	g.now = g.t - uSeason.x * swing(g.line, g.rain);
	g.white = snowed(g.now - 0.004 * patches - 3.0 * g.grad.y, g.rain) * holds;
	g.water = smoothstep(0.3, 0.7, wet.r + wet.g);
	g.lake = wet.g / max(wet.r + wet.g, 0.001);
	g.depth = wet.b * wet.b * 1250.0;
	g.arid = sat(4.0 * (0.95 - g.rain / dryLimit(g.t)));
	g.wash = g.arid > 0.0 ? g.hand - 1.0 - max(0.0, (500.0 - g.rain) / 20.0) : 1e9;
	vec3 used = texture(uUsed, vUV).rgb;
	vec4 past = texture(uPast, g.m / uBounds);
	// On a road that is whose road it is (LandUse.cs), and whose the land is, is told beside it.
	float way = rankAt(vUV), rank = way, verge = 1.0 + min(2.6 / uPixel, 3.0);
	if (255.0 / 32.0 * used.g < verge && used.r > 0.0) {
		vec2 d = vec2(4.0 / 256.0, 0.0), up = vec2(texture(uUsed, vUV + d.xy).g - texture(uUsed, vUV - d.xy).g, texture(uUsed, vUV + d.yx).g - texture(uUsed, vUV - d.yx).g);
		rank = rankAt(vUV + (verge + 2.0) / 256.0 * normalize(up + 1e-4));
	}
	float k = grown(rank, past) * (1.0 - uWild);
	g.use = useNow(used.r, rank, k);
	// How much the place uses of its land where it is told whether this is a field: that may lie off the tile, so the slope here is followed to it.
	g.farm = 0.0;
	if (g.use < 0.72) {
		float reach = clamp(150.0 / uPixel, 1.0, 32.0) / 256.0;
		vec2 a = max(vUV - reach, 0.5 / 256.0), b = min(vUV + reach, 1.0 - 0.5 / 256.0);
		vec2 low = vec2(texture(uUsed, vec2(a.x, vUV.y)).r, texture(uUsed, vec2(vUV.x, a.y)).r), high = vec2(texture(uUsed, vec2(b.x, vUV.y)).r, texture(uUsed, vec2(vUV.x, b.y)).r);
		if (used.r + low.x + low.y + high.x + high.y > 0.0) {
			plot = furlong(g.m);
			g.farm = useNow(clamp(used.r + dot((high - low) / (b - a), plot.aside / (256.0 * uPixel)), 0.0, 0.7), rank, k);
		}
	}
	// Where houses stood 120 years ago and none do now, nettles grow over their floors.
	g.waste = used.r > 0.7 && g.use < 0.71 ? sm((useNow(used.r, rank, grown(rank, texture(uOnce, g.m / uBounds)) * (1.0 - uWild)) - 0.72 + 0.12 * mosaic(g.m, 90.0, 62)) / 0.12) : 0.0;
	g.mined = rank > 250.5 && rank < 254.5 ? 1.0 : 0.0;
	// A village's street is there once houses stand along it, and a town's leads on from them once there are roads to lead to.
	bool high = abs(way - 1.0) < 0.5, empty = used.r > 0.7 && g.use < 0.71;
	g.road = mix(8.0, 255.0 / 32.0 * used.g, smoothstep(0.0, 0.05, empty && !high && way < 254.5 ? 0.0 : grown(high && g.use < 0.71 ? 255.0 : way, past) * (1.0 - uWild)));
	g.paved = used.r < 0.71 || way < 1.5 || way > 254.5 ? uHere.y : 0.0;
	g.craft = past.g;
	g.woods = mix(past.b, 1.0, uWild);
	g.ice = 510.0 * used.b - 100.0;
	g.sand = g.ice > 0.0 ? 0.0 : wet.b * (1.0 - g.water);
	g.rubble = wet.b;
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
	return m > 0.0 ? m * sm((vnoise(g.m / 900.0, 7) - 0.55) / 0.1) : 0.0;
}

// Bare rock the waves wash: vegetation.ts rocky().
float rocky(Ground g) {
	if (g.water >= 0.5 || g.metres < -1.0 || g.metres > 26.0 || g.hand <= 4.0) return 0.0;
	float steep = sm((g.slope - 0.15) / 0.3);
	return steep * sm((3.0 + 14.0 * steep + 8.0 * vnoise(g.m / 90.0, 18) - g.metres) / 4.0);
}

// Share of the ground that is fields: vegetation.ts tilled(), and its mean where it is too small to see.
float tilled(Ground g) {
	float share = g.farm / 0.7 * (1.0 - sm((g.use - 0.7) / 0.02)) * (1.0 - g.waste); // no one ploughs between houses
	if (share == 0.0) return 0.0;
	return mix(share, sm((1.2 * share - 0.1 - plot.poor) / 0.05 + 0.5), smoothstep(2.0, 5.0, 500.0 / mpp));
}

// Mean tree cover: vegetation.ts canopy().
float canopy(Ground g, bool beach, float mangal, float washed) {
	if (g.water >= 0.5 || g.bank < 1.5 || g.road * uPixel < 1.5 || g.ice > -6.0) return 0.0;
	if (beach) return 0.3 * (1.0 - washed) * sm((g.t - 20.0) / 3.0) * sm((g.rain - 700.0) / 500.0);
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
	c = mix(c * (1.0 - tilled(g)) * (1.0 - 0.8 * g.waste), 0.07, sm((g.use - 0.7) / 0.1)); // in yards and gardens a few
	return c * (1.0 - washed) * sm((g.t - 1.0) / 3.0) * (1.0 - sm((g.slope - 0.7) / 0.7)) * (1.0 - sm(g.snow / 0.3));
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

// How far m lies under one of the lone trees of open country, one in some of its cells: 'there' of them have one. They keep
// their share of a pixel when they are smaller than that.
float lone(vec2 m, float there) {
	const float CELL = 60.0;
	vec2 i = floor(m / CELL);
	float luck = hash(int(i.x), int(i.y), 96), r = 3.2 + 3.5 * fract(luck * 91.7);
	if (luck > there) return 0.0;
	vec2 at = (i + 0.2 + 0.6 * vec2(fract(luck * 373.1), fract(luck * 1747.3))) * CELL;
	r += 7.0 * resolved(3.0) * (vnoise(m / 3.0, 97) - 0.5);
	return sat((r - length(m - at)) / mpp + 0.5) * min(1.0, 4.0 * r * r / (mpp * mpp));
}

// Bare ground for the climate: desert, straw to lush grass, fen, tundra, scree. Hollows hold water and ridges dry out,
// and no two stretches of country get quite the same rain, so greens and golds run through each other at every scale.
vec3 grassland(Ground g, out float bare) {
	float dry = dryLimit(g.t);
	float grass = grassLimit(g.t);
	float warm = sat((g.t - 8.0) / 12.0);
	float rain = g.rain * (1.0 + 0.2 * mosaic(g.m, 60000.0, 40) + 0.4 * g.hollow + 0.6 * exp(-g.hand / 5.0) - 0.25 * sm((g.hand - 6.0) / 40.0));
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
	float stony = 0.0;
	if (g.t < 6.5) {
		c = mix(TUNDRA, c, sat((g.t - 0.5 + 2.0 * mosaic(g.m, 2000.0, 60)) / 3.0));
		stony = sat((-3.0 - g.t + 2.0 * mosaic(g.m, 1500.0, 70) - g.hollow) / 3.0);
	}
	bare = max(stony, sat((dry - rain) / (0.4 * dry)));
	return mix(c, SCREE, stony);
}

// Grass and crops c as the season has them: dull straw in the cold; in the wet winters of warm dry coasts, green; and where the
// tropics have a dry season, parched.
vec3 grazed(vec3 c, Ground g) {
	if (uSeason.y == 0.0) return c;
	float grows = (1.0 - g.arid) * (1.0 - g.sand), winter = max(uSeason.x, 0.0), dry = 1.0 - sm((g.rain / grassLimit(g.t) - 1.0) / 0.8);
	c = mix(c, vec3(0.52, 0.46, 0.33), 0.75 * grows * sat((8.0 - g.now) / 7.0));
	c = mix(c, vec3(0.4, 0.49, 0.23), 0.5 * grows * winter * dry * sat((g.now - 4.0) / 4.0) * (1.0 - sm((g.t - 17.0) / 3.0)));
	return mix(c, vec3(0.67, 0.57, 0.36), 0.6 * grows * winter * dry * sm((g.t - 19.0) / 3.0));
}

// The crops of a field, or the wood for poles and fuel that stands in its place, with tracks and hedges between.
vec3 fields(Ground g, out float hedge, out float ditch, out float pool, out float copse, out vec4 sward, inout float shade) {
	vec2 p = plot.p, in_ = plot.in_;
	int id = plot.id, row = plot.row, column = plot.column;
	float wide = plot.wide, brink = plot.brink, turn = 6.2831853 * plot.own, pick = hash(id + column, row, 55);
	float lush = sat((g.t - 18.0) / 5.0) * sat((g.rain - 1100.0) / 400.0);
	vec3 wheat = mix(vec3(0.7, 0.63, 0.43), vec3(0.57, 0.58, 0.32), lush), green;
	// A great field has one kind of each: rye for wheat where it is cold; barley, oats where it is cool and wet, and millet where it is hot.
	float sort = fract(11.7 * plot.own);
	bool rye = sort < sat((12.0 - g.t) / 6.0), millet = sort < sat((g.t - 14.0) / 5.0), oats = sort > 1.0 - sat((13.0 - g.t) / 6.0) * sat((g.rain - 500.0) / 300.0);
	if (rye) wheat = vec3(0.65, 0.62, 0.45);
	green = millet ? vec3(0.54, 0.54, 0.31) : oats ? vec3(0.52, 0.55, 0.37) : vec3(0.56, 0.56, 0.31);
	vec3 plough = mix(vec3(0.53, 0.45, 0.31), vec3(0.46, 0.39, 0.27), lush), graze = vec3(0.47, 0.51, 0.31);
	if (uSeason.y != 0.0 && g.t < 18.0) { // the wheat is up in winter and spring, and the spring corn stands as stubble after it
		wheat = uSeason.y < 0.0 ? vec3(0.4, 0.52, 0.25) : uSeason.x < 1.0 ? plough : mix(plough, green, 0.4);
		green = uSeason.y > 0.0 && uSeason.x < 1.0 ? vec3(0.62, 0.55, 0.39) : plough;
	}
	vec3 crop = pick < 0.38 ? wheat : pick < 0.62 ? green : pick < 0.76 ? plough : graze;
	float stands = pick < 0.38 ? (uSeason.y == 0.0 ? (rye ? 1.05 : 0.8) : uSeason.y < 0.0 ? 0.4 : 0.12) : pick < 0.62 ? (uSeason.y == 0.0 ? (millet ? 0.7 : 0.5) : 0.12) : pick < 0.76 ? 0.0 : 0.15;
	sward = vec4(0.5 + 0.5 * vec2(cos(turn), sin(turn)), stands * (0.85 + 0.3 * hash(id + column, row, 57)), step(pick, 0.76));
	float strip = hash(int(floor(p.x / 14.0)), row + id, 52) - 0.5;
	crop *= 1.0 + 0.24 * strip * resolved(14.0) + (pick < 0.76 ? 0.03 : 0.0) * sin(0.8976 * p.x) * resolved(7.0);
	float edge = min(min(min(in_.x, wide - in_.x), min(in_.y, DEEP - in_.y)), brink), rough = 2.0 * noiseAt(g.w, 16.0) + 1.2 * noiseAt(g.w, 4.0);
	// From afar, thinner than a pixel, they still draw the country's net of lines.
	hedge = (1.0 - smoothstep(0.8, max(2.2, 1.3 * mpp), edge + rough)) * step(0.45, hash(id + column, row, 56)) * min(1.0, 2.5 / mpp) * smoothstep(14.0, 6.0, mpp);
	if (uPixel > 3.0) {
		// The trees in it (spare() in vegetation.ts), with their shadows, where a tile is too coarse to have them stand.
		vec2 lee = 9.0 * normalize(SUN.xy), at_ = in_ + mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * lee;
		float beside = min(min(at_.x, wide - at_.x), min(at_.y, DEEP - at_.y)), there = step(0.45, hash(id + column, row, 56)) * smoothstep(16.0, 9.0, mpp);
		float crown = there * sm((7.0 - edge) / 3.0) * sm(5.0 * vnoise(g.m / 17.0, 66) - 2.4);
		shade *= 1.0 - 0.45 * (1.0 - crown) * there * sm((7.0 - beside) / 3.0) * sm(5.0 * vnoise((g.m + lee) / 17.0, 66) - 2.4);
		hedge = max(hedge, crown);
	}
	crop = mix(crop, vec3(0.5, 0.52, 0.33), (1.0 - smoothstep(1.0, 2.5, edge)) * resolved(6.0)); // a grassy balk
	// In dry country canals bring a river's water, and ditches hand it on from field to field.
	float dug = uHere.z * sm((1.3 * dryLimit(g.t) - g.rain) / 60.0);
	ditch = dug * max(1.0 - smoothstep(0.7, 1.4, edge), 0.0) * resolved(5.0);
	ditch = max(ditch, dug * (1.0 - smoothstep(3.0, 4.5, brink)) * resolved(9.0));
	hedge *= 1.0 - dug;
	// From afar each great field has one colour: they take turns at winter corn, spring corn and rest.
	float turn_ = fract(7.3 * plot.own);
	vec3 afar = mix(vec3(0.66, 0.59, 0.37), turn_ < 0.35 ? wheat : turn_ < 0.7 ? green : plough, 0.75 * smoothstep(1.5, 5.0, GREAT / mpp));
	crop = mix(afar, crop, smoothstep(3.0, 12.0, DEEP / mpp));
	// Where it is hot and wet, rice (crops() in history.ts), at the edge of its climate on some great fields only: small plots behind banks of earth that keep to the slope, some under water.
	float rice = step(plot.own + 0.001, 0.8 * sm((g.t - 20.0) / 2.0) * sm((g.rain - 900.0) / 200.0));
	pool = 0.0;
	if (rice > 0.0) {
		const float STEP = 1.4; // metres from one terrace to the next
		float level = g.metres / STEP + 0.4 * noiseAt(g.w, 64.0);
		vec2 bent = p + 2.5 * vec2(noiseAt(g.w, 32.0), noiseAt(g.w + 31.0, 32.0));
		float lane = floor(bent.y / 21.0), long_ = 38.0 + 44.0 * hash(id, int(lane), 50), along = bent.x / long_ + hash(id, int(lane), 51), across = fract(bent.y / 21.0);
		float bank = min(min(min(fract(along), 1.0 - fract(along)) * long_, min(across, 1.0 - across) * 21.0), min(fract(level), 1.0 - fract(level)) * STEP / max(g.slope, 0.004));
		float own = hash(id + int(floor(along)), int(lane) + 311 * int(floor(level)), 57);
		bool ripe = uSeason.y > 0.0;
		vec3 grown_ = ripe ? vec3(0.66, 0.6, 0.3) : mix(vec3(0.33, 0.45, 0.22), vec3(0.56, 0.57, 0.3), sat(0.6 * mix(0.5, own, resolved(9.0)) + 1.3 * pick + 0.5 * vnoise(g.m / 180.0, 60) - 0.7)); // planted weeks apart
		// Neighbours flood their plots in the same weeks.
		float flooded = (ripe ? 0.15 : 0.6) * sm(1.6 * fract(7.7 * pick) + 0.9 * vnoise(g.m / 260.0, 62) - 0.9);
		vec3 paddy = own < flooded ? mix(vec3(0.4, 0.47, 0.42), vec3(0.4, 0.5, 0.28), own / flooded) : grown_;
		paddy = mix(vec3(0.48, 0.46, 0.29), paddy, smoothstep(0.4, 1.3, bank));
		pool = own < flooded ? (1.0 - 0.6 * own / flooded) * smoothstep(1.0, 1.6, bank) * resolved(9.0) : 0.0;
		crop = mix(crop, mix(mix(afar, mix(grown_, vec3(0.4, 0.48, 0.38), flooded), smoothstep(3.0, 12.0, DEEP / mpp)), paddy, resolved(9.0)), rice);
		sward.b = own < flooded ? 0.2 * own / flooded : ripe ? 0.8 : 0.3 + 0.5 * own;
		sward.a = 0.3; // set out by hand, not ploughed
		hedge *= 1.0 - rice;
	}
	copse = step(0.93, pick) * step(3.0, edge + rough) * step(3.0, g.t) * step(1.4 * dryLimit(g.t), g.rain) * (1.0 - rice) * smoothstep(5.0, 12.0, DEEP / mpp);
	return crop;
}

// Where people live: trodden earth and gardens, and under tiles that don't draw the houses, their roofs.
vec3 town(Ground g, inout float shade) {
	vec3 c = mix(vec3(0.42, 0.47, 0.27), vec3(0.54, 0.48, 0.38), sat(5.0 * (g.use - 0.8) + 1.6 * mosaic(g.m, 60.0, 53)));
	if (g.mined > 0.0) return mix(vec3(0.5, 0.45, 0.38), vec3(0.42, 0.37, 0.31), sat(0.5 + 1.6 * mosaic(g.m, 18.0, 53) + 0.8 * mosaic(g.m, 3.0, 54))); // trampled spoil
	if (uPixel < 8.0) return c;
	vec4 q = cells(g.m / 11.0);
	float roof = sm((q.w + 2.0 * g.use - 1.4) / 0.2) * smoothstep(0.05, 0.15, q.x), seen = resolved(11.0);
	shade *= 1.0 + seen * roof * (0.9 * dot(q.yz, SUN.xy) + 0.1);
	// Tiles and thatch; palm leaves in the wet south, mud in dry country, shingles in the north.
	float own = fract(q.w * 9.1);
	vec3 tiles = mix(vec3(0.56, 0.33, 0.23), vec3(0.5, 0.43, 0.32), max(own, sm((g.t - 16.0) / 3.0) * sm((g.rain - grassLimit(g.t)) / 200.0)));
	tiles = mix(mix(tiles, vec3(0.42, 0.38, 0.31), sm((8.0 - g.t) / 4.0)), vec3(0.72, 0.6, 0.45), sm((1.5 - g.rain / dryLimit(g.t)) / 0.3));
	// A town has its own colour, as its houses have close up (buildings.ts).
	float near_ = 2400.0;
	vec3 its = tiles;
	for (int k = 0; k < ${TOWNS} && uTowns[k].z >= 0.0; k++) {
		float far = distance(uTowns[k].xy, vUV * 256.0 * uPixel);
		if (far > near_) continue;
		near_ = far;
		bool level = uTowns[k].z > 4.5;
		its = mix(level ? vec3(0.72, 0.6, 0.45) : roofColour(uTowns[k].z, own), limewash(uTowns[k].w), level ? 0.45 : 0.15);
	}
	tiles = mix(its, tiles, smoothstep(1700.0, 2400.0, near_));
	tiles *= 1.0 + (1.0 - seen) * (0.35 * mosaic(g.m, 120.0, 55) - 0.16); // quarters of a town, crowded or full of yards, and the shade in its lanes
	// Blocks of houses, each a little lighter or darker than the next, between its streets and yards.
	float block = 0.72;
	for (float s = 120.0; s > 30.0; s *= 0.4) {
		vec4 b = cells(g.m / s);
		float told = resolved(s) * (1.0 - seen);
		tiles *= 1.0 + 0.25 * told * b.w;
		block *= 1.0 + told * (1.25 * smoothstep(0.02, 0.14, b.x) - 1.0);
	}
	return mix(c, tiles, mix(min(block, 1.0) * sm((g.use - 0.68) / 0.12), roof, seen));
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
	c *= mix(vec3(0.9, 0.95, 1.0), vec3(1.1, 1.05, 0.95), sm((g.hand - 5.0) / 120.0));
	c *= (1.0 + 0.32 * mosaic(g.m, 5000.0, 110)) * (1.0 + 0.2 * stand * vec3(1.0, 0.6, 0.2));
	// Broadleaves of temperate woods, and the larches among conifers, shed their leaves.
	float sheds = max(0.2, sat((g.t - 1.0) / 6.0 + 0.4 * stand)) * (1.0 - sat((g.t - 13.0) / 5.0));
	c = mix(c, turning(c, g.now, sat(0.45 + 0.9 * mosaic(g.m, 1500.0, 111))), sheds);
	return mix(c, SNOW, 0.25 * g.white);
}

// Crowns seen from afar: clumps and stands of trees, then single ones as a pixel can show them, from the texture of foliage
// (trees.ts) with its boughs as large as trees. Turns 'wood', the share of the ground they cover, into covered or bare for
// each, and returns how they catch the light; 'kind' tells single trees apart (-1 to 1).
float crowns(vec2 w, inout float wood, out float kind) {
	float share = wood, tone = 1.0;
	mat2 turn = mat2(1.0);
	vec2 bent = w + 5.0 * vec2(noiseAt(w, 32.0), noiseAt(w + 31.0, 32.0));
	for (float s = 365.6; s > 20.0; s /= 2.6) {
		turn = mat2(0.8, 0.6, -0.6, 0.8) * turn; // so the rows of cells never line up
		float seen = resolved(s);
		if (seen <= 0.0) break;
		vec4 q = cells(turn * bent / s);
		wood = mix(wood, smoothstep(0.42, 0.58, share + 0.25 * q.w), seen);
		seen *= 0.4 * (1.0 - smoothstep(12.0, 40.0, s / mpp));
		tone *= (1.0 - 0.9 * seen * dot(q.yz, turn * SUN.xy)) * (1.0 - 0.35 * seen * (1.0 - smoothstep(0.0, 0.3, q.x))) * (1.0 + 0.26 * seen * q.w);
	}
	// Smaller trees, and here and there larger ones above them.
	float seen = resolved(8.0);
	vec4 crown = texture(uFoliage, bent / 64.0), giant = texture(uFoliage, bent.yx / 102.4 + 0.3);
	if (giant.z + 0.35 * giant.w > crown.z + 0.3) crown = giant.yxzw;
	kind = seen * (2.0 * crown.w - 1.0);
	wood = mix(wood, smoothstep(0.42, 0.58, share + 0.5 * kind) * max(smoothstep(0.35, 0.5, crown.z), smoothstep(0.7, 0.9, share)), seen);
	return tone * mix(1.0, 0.1 + 0.9 * smoothstep(0.1, 0.8, crown.z) - 2.0 * dot(crown.xy - 0.5, SUN.xy), seen) * (1.0 + 0.25 * kind);
}

// A glacier (WG-040): old snow above the snowline, below it bare ice, dirtier the lower it lies, in bands bent by its flow. It
// cracks across its way where it runs steeply; its level lines show that way, and lie the closer the steeper it is.
// Rubble hems it, and buries its end.
vec3 glacier(Ground g, inout float shade, out float snow) {
	float melted = g.line - g.metres + 200.0 * mosaic(g.m, 2500.0, 80);
	snow = sat(0.5 - melted / 250.0);
	float dirt = sat((melted - 350.0) / 1300.0) + 0.5 * mosaic(g.m, 500.0, 81);
	vec3 c = mix(mix(vec3(0.84, 0.87, 0.88), vec3(0.71, 0.79, 0.83), sat(0.5 + mosaic(g.m, 900.0, 82))), vec3(0.52, 0.53, 0.52), sat(dirt));
	// Streaks along its way: noise averaged along it.
	vec2 d = vec2(6.0 / 256.0, 0.0), way = vec2(height(vUV + d) - height(vUV - d), height(vUV + d.yx) - height(vUV - d.yx));
	way /= length(way) + 0.01;
	float grain = max(45.0, 4.0 * mpp), streak = 0.0;
	for (float k = -4.0; k < 4.5; k++) streak += vnoise((g.m + 0.8 * k * grain * way) / grain, 89) - 0.5;
	c *= 1.0 + 0.07 * streak * (1.0 - 0.8 * snow);
	float bent = g.metres + 6.0 * mosaic(g.m, 400.0, 83), run = max(g.slope, 0.04);
	c *= 1.0 + 0.09 * sin(0.251 * bent) * smoothstep(3.0, 8.0, 25.0 / (run * mpp)) * (1.0 - snow) * sm(3.0 * mosaic(g.m, 4000.0, 91));
	float torn = sm((g.slope - 0.12 + 0.12 * mosaic(g.m, 700.0, 84)) / 0.25) * sm(g.slope / 0.05 - 1.0), seen = smoothstep(2.0, 6.0, 9.0 / (run * mpp));
	float across = fract(bent / 9.0 + 1.6 * vnoise(g.m / 130.0, 85)), wide = 0.12 + 0.25 * torn;
	float crack = smoothstep(wide, 0.5 * wide, abs(across - 0.5)) * sm((vnoise(g.m / 60.0, 86) + torn - 0.95) / 0.2);
	c = mix(c, mix(vec3(0.27, 0.43, 0.54), vec3(0.55, 0.68, 0.78), snow), 0.8 * crack * seen);
	c = mix(c, vec3(0.55, 0.69, 0.77), 0.4 * torn * (1.0 - seen) * (1.0 - 0.5 * snow));
	shade *= 1.0 - 0.35 * crack * seen * snow;
	c = mix(c, SNOW, snow * (1.0 - 0.9 * crack * seen));
	float covered = max(max(sat(1.2 - g.ice / 25.0), sm(dirt - 0.6)), g.rubble > 0.0 ? sm(1.5 * g.rubble - 0.15 + 0.3 * streak + 1.2 * (vnoise(g.m / 500.0, 90) - 0.5)) : 0.0);
	return mix(c, SCREE * 0.72, (1.0 - snow) * covered * 0.85);
}

// Land colour, unlit; what it is made of (rock, stones and sand, snow; b its share of the sun) for the close-up; its texture's shading.
vec3 landColour(Ground g, out vec4 matter, out vec4 sward, out float shade) {
	float mangal = mangrove(g), washed = rocky(g);
	float over = g.metres - 2.5 - 4.0 * vnoise(g.m / 90.0, 18);
	float dry = sm((g.hand - 3.0) / 3.0); // wet ground behind the shore is no sand: gradually, for its height comes in whole metres
	bool beach = g.metres > -1.0 && over < 0.0 && dry > 0.0 && mangal < 0.5 && uPixel < 200.0;
	float t = sat((g.t + 5.0) / 30.0);
	float bare;
	vec3 c = grazed(grassland(g, bare), g);
	if (beach) c = mix(c, t < 0.6 ? mix(SAND0, SAND1, t / 0.6) : mix(SAND1, SAND2, (t - 0.6) / 0.4), sm(-2.0 * over) * dry * (1.0 - washed));
	if (mangal > 0.0) c = mix(c, mix(SEDGE, MUD, sm(1.2 * mosaic(g.m, 260.0, 48) + 0.35)) * (1.0 + 0.3 * mosaic(g.m, 1200.0, 49)), mangal); // mud shows between the sedge
	// Light and dark, warm and cool patches down to a few metres.
	float patchy = mosaic(g.m, 700.0, 130) * (1.0 - 0.4 * g.arid) * (1.0 - 0.7 * g.sand);
	c *= 1.0 + (beach ? 0.06 : 0.1) * patchy;
	if (!beach) c = mix(c, c * vec3(1.04, 1.0, 0.93), sat(mosaic(g.m + 50.0, 300.0, 150)) * (1.0 - g.sand));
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
	float scree = sm((steep - 0.62 + 0.15 * cold) / 0.3) * (1.0 - rock) * (1.0 - g.sand) * (0.35 + 0.65 * cold);
	// What falls off the crags gathers in the hollows at their feet.
	scree = max(scree, (1.0 - rock) * sm(3.0 * g.hollow - 0.5) * sm((steep - 0.3 + 0.1 * cold) / 0.25) * sm((8.0 - g.t) / 6.0));
	c = mix(c, SCREE * mix(vec3(1.0), vec3(1.05, 0.98, 0.88), patchy), scree);
	// The country's stone, bedded in bands that waver.
	rock = max(rock, washed);
	if (rock > 0.0) {
	float region = 0.0, beds = 0.0;
	for (float i = 0.0, wave = 60000.0, strength = 0.9; i < 7.0; i++, wave *= 0.47, strength *= 0.88) // as in buildings.ts
		region += strength * (vnoise(g.m / wave + i * 7.3, 200 + int(i)) - 0.5) * smoothstep(2.5, 5.0, wave / mpp);
	vec3 stone = countryStone(region, g.arid * sm((g.t + 2.0) / 6.0));
	for (float bed = 160.0; bed > 40.0; bed *= 0.4)
		beds += sin(6.2831853 * (g.metres / bed + 1.5 * vnoise(g.m / (12.0 * bed), 19))) * smoothstep(8.0, 20.0, bed / (mpp * max(g.slope, 0.3)));
	stone *= 1.0 + 0.1 * (1.0 + g.arid) * beds * sat(0.2 + 2.0 * mosaic(g.m, 5000.0, 205)) + 0.35 * mosaic(g.m, 400.0, 210);
	stone *= 1.0 - 0.45 * washed * lapped; // black with weed and lichen by the water
	c = mix(c, stone, rock);
	}
	c = mix(c, c * 0.6 + TUNDRA * 0.3, 0.5 * scree * sat(mosaic(g.m, 90.0, 230)));

	shade = 1.0;
	float farmed = 0.0, pool = 0.0, shaw = 0.0, built = sm((g.use - 0.72 + 0.12 * mosaic(g.m, 200.0, 57)) / 0.2);
	// Grass is as tall as the rain lets it grow, in patches.
	sward = vec4(0.5, 0.5, (0.3 + 0.7 * sat(g.rain / grassLimit(g.t) - 0.4)) * (0.2 + 0.7 * sat(0.5 + 1.2 * mosaic(g.m, 45.0, 59))) * (1.0 - g.sand) * (1.0 - g.arid) * (1.0 - sat(bare)), 0.0);
	if (g.use > 0.0 || g.farm > 0.0) {
		farmed = tilled(g);
		if (g.use < 0.72) {
			float hedge, ditch, copse;
			vec4 sown;
			vec3 crop = fields(g, hedge, ditch, pool, copse, sown, shade);
			copse *= step(g.use, 0.7);
			farmed *= 1.0 - copse;
			shaw = 0.75 * copse;
			sown.b = mix(sown.b, 1.5, hedge);
			if (farmed > 0.05) sward = sown;
			sward.ba *= 1.0 - sm(2.0 * farmed) * ditch;
			c = mix(c, mix(crop, grazed(crop, g), 0.45) * (1.0 + 0.12 * patchy), 0.9 * farmed);
			c = mix(c, canopyColour(g), 0.8 * farmed * hedge);
			c = mix(c, vec3(0.27, 0.38, 0.39), 0.9 * sm(2.0 * farmed) * ditch);
		}
		c = mix(c, vec3(0.55, 0.56, 0.36) * (1.0 + 0.3 * mosaic(g.m, 14.0, 61)), 0.5 * g.waste);
		if (built > 0.0) {
			vec3 trodden = town(g, shade);
			c = mix(c, g.mined > 0.0 ? trodden : grazed(trodden, g), built);
			sward.ba *= 1.0 - built;
		}
	}

	c = mix(c, SNOW * (1.0 + 0.05 * patchy), g.white * (0.95 - 0.45 * built - 0.2 * farmed));

	if (shaw > 0.0) g.use = 0.0;
	float open = canopy(g, beach, mangal, washed);
	if (open > 0.0) open = max(open, shaw);
	float wood = cover(g.m, g.hand, open) * (1.0 - 0.75 * built);
	// Woods are felled a stretch at a time (vegetation.ts).
	if (g.woods < 1.0) {
		float stand = 0.5;
		for (int i = 0; i < COUPES.length(); i++) stand += resolved(0.5 * COUPES[i].x) * COUPES[i].y * (vnoise(g.m / COUPES[i].x, int(COUPES[i].z)) - 0.5);
		wood *= mix(g.woods, smoothstep(-0.18, 0.18, g.woods - min(0.17, 0.07 + 0.25 * g.woods) - 0.65 * sm(stand)), resolved(0.5 * COUPES[0].x));
	}
	// Woods grow up the gullies between the crags of grassy hills, where the tile is too coarse to show each tree.
	wood = max(wood, 0.7 * sat(3.0 * g.hollow - 0.8) * sm((g.t - 2.0) / 3.0) * sm((g.rain - 0.7 * grassLimit(g.t)) / 250.0) * smoothstep(6.0, 30.0, uPixel) * (1.0 - g.snow));
	bool trees = uTrees > 0.5;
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
			leaves *= mix(vec3(1.0), vec3(1.0 + 0.45 * kind, 1.0 + 0.28 * kind, 1.0 + 0.05 * kind), 0.4 + 0.6 * sat((g.t - 8.0) / 18.0));
			shade *= mix(1.0, 1.15 * tone, crowned);
		}
		// From afar, crowns fill more of the ground than their share of it (they are wider than their spacing).
		c = trees ? mix(c, mix(turning(FLOOR, g.now, 0.6), SNOW, 0.8 * g.white), 0.85 * wood) : mix(c, leaves, crowned);
	}
	if (!trees && open > 0.0 && mpp < 30.0) {
		float there = 9.0 * open * sat(4.0 * g.woods) * (1.0 - sat(3.0 * wood));
		float crown = lone(g.m, there);
		shade *= 1.0 - 0.5 * (1.0 - crown) * lone(g.m + 9.0 * normalize(SUN.xy), there);
		c = mix(c, canopyColour(g) * (1.0 + 1.2 * resolved(3.0) * (vnoise(g.m / 2.5, 98) - 0.5)), crown);
	}
	// Crowns, tufts and clods too small to draw one by one: a grain that is always a few pixels across, faint on open grass.
	float grain = 0.0;
	for (float w = 64.0; w >= 2.0; w *= 0.5) grain += (1.0 - smoothstep(14.0, 40.0, w / mpp)) * seenNoise(g.w + w, w);
	shade *= 1.0 + (trees ? 0.08 : mix(0.08, 0.22, sat(2.0 * wood + 2.0 * bare))) * (1.0 - 0.7 * g.snow) * (1.0 - 0.8 * g.sand) * (1.0 - 0.6 * farmed) * grain;
	// Roads of trodden earth: a line at least a pixel wide, the fainter the wider that is; close up, with uneven verges.
	float verge = resolved(3.0) * (1.8 * vnoise(g.m / 3.0, 93) + 0.8 * vnoise(g.m / 0.9, 94)) / uPixel;
	float road = (1.0 - smoothstep(0.35, 1.0, g.road - verge)) * mix(0.35, 1.0, smoothstep(0.2, 0.7, g.craft)) * mix(0.9, 0.4, smoothstep(6.0, 150.0, uPixel)) * (1.0 - 0.5 * built * step(8.0, uPixel)) * (1.0 - 0.6 * g.white);
	vec3 way = vec3(0.67, 0.59, 0.46);
	float cobbled = g.paved > 0.0 ? (1.0 - smoothstep(0.2, 1.0, g.road - 0.2 * verge)) * (1.0 - mix(0.7, 0.15, built) * resolved(6.0) * sm(3.0 * mosaic(g.m, 25.0, 95) - 0.2)) : built > 0.0 ? sm((g.use - 0.92) / 0.05) * (0.75 + 0.25 * sm(0.5 + mosaic(g.m, 25.0, 58))) : 0.0; // in a town, worn and dirty in places
	way = mix(way, g.paved > 0.0 ? vec3(0.56, 0.54, 0.49) : vec3(0.62, 0.56, 0.47), cobbled);
	c = mix(c, way * (1.0 + 0.15 * mosaic(g.m, 20.0, 54)), road);
	c = mix(c, SNOW * (1.0 + 0.05 * patchy), g.snow);
	float iced = smoothstep(-4.0, 4.0, g.ice + 6.0 * mosaic(g.m, 60.0, 87));
	if (g.ice > -60.0) {
		float moraine = sm((60.0 + g.ice) / 40.0) * sm((g.line + 100.0 - g.metres) / 300.0); // the rubble it has pushed aside
		c = mix(c, SCREE * (0.9 + 0.2 * mosaic(g.m, 80.0, 88)), 0.7 * moraine * (1.0 - g.snow));
	}
	if (iced > 0.0) {
		float snow;
		c = mix(c, mix(glacier(g, shade, snow), SNOW, 0.85 * g.white), iced);
	}
	float loose = max(max(beach ? 1.0 - washed : bare, max(0.5 * max(road, built), road * built)), max(scree, gravel));
	float under = max(max(g.snow, g.white), iced);
	cobbled *= road * (1.0 - under);
	loose *= 1.0 - cobbled;
	sward.rg = mix(sward.rg, vec2(1.0), cobbled);
	sward.ba *= (1.0 - road) * (1.0 - under);
	sward.a *= 1.0 - pool;
	sward.b *= (1.0 - 0.6 * wood) * (1.0 - sat(1.5 * loose)) * (1.0 - rock) / 1.6;
	matter = vec4(mix(vec2(rock, loose), vec2(1.0), pool * farmed * (1.0 - road)) * (1.0 - under), 1.0 - g.shadow, under); // rock and stones at once: water
	return c;
}

// The sea or lake bed, unlit.
vec3 bedColour(Ground g, float weed) {
	float d = g.depth;
	vec3 c = d < 8.0 ? mix(BED0, BED8, d / 8.0) : d < 40.0 ? mix(BED8, BED40, (d - 8.0) / 32.0)
		: mix(BED40, BED200, sat((d - 40.0) / 160.0));
	// Coral heads and sand channels in warm shallow seas, on reefs with clean sand between; none in the surf.
	float reef = sat((-6.0 + 6.5 * g.line / 1000.0 - 21.0) / 2.0) * (1.0 - sat((d - 20.0) / 20.0)) * sat(d - 0.8);
	reef *= smoothstep(0.42, 0.62, vnoise(g.m / 420.0, 21) + 0.35 * (vnoise(g.m / 90.0, 22) - 0.5));
	if (reef > 0.0) {
		float fine = 1.0 - sat((mpp - 2.0) / 10.0);
		float spots = sat((0.6 * vnoise(vec2(g.m.x + 0.6 * g.m.y, g.m.y - 0.6 * g.m.x) / 16.0, 5)
			+ 0.4 * vnoise(g.m / 5.3, 13) - 0.38) / 0.35) * fine + 0.5 * (1.0 - fine);
		vec3 coral = mix(mix(CORAL0, CORAL1, vnoise(g.m / 40.0, 6)), CORAL2, vnoise(g.m / 9.0, 8) * 0.5);
		c = mix(c, coral, reef * spots * 0.8);
	}
	// Cold seas have rock and kelp under them, not white sand.
	c *= mix(vec3(0.42, 0.45, 0.4), vec3(1.0), sat((g.t - 6.0) / 10.0));
	// Lakes: pale sand and shingle the waves have washed along the shore, silt further out, with weed on the shelf.
	float washed = exp(-d / 1.5);
	vec3 lake = mix(LAKEBED, 0.9 * BED0, washed) * (1.0 + (0.3 - 0.22 * washed) * mosaic(g.m, 200.0, 320));
	return mix(c, mix(lake, WEED, weed), g.lake);
}

// Streaks drawn out along winding currents, -1 to 1: smooth noise, bent by broader noise, down to a few pixels.
float currents(vec2 m) {
	m += 26000.0 * (vec2(vnoise(m / 45000.0, 332), vnoise(m / 45000.0, 333)) - 0.5);
	m += 7000.0 * (vec2(vnoise(m / 14000.0, 330), vnoise(m / 14000.0, 331)) - 0.5);
	m = vec2(dot(m, WIND), 2.5 * dot(m, vec2(-WIND.y, WIND.x)));
	float sum = 0.0, strength = 1.25;
	for (float w = 18000.0; w > 40.0; w *= 0.37) {
		sum += strength * smoothstep(3.0, 9.0, w / mpp / 2.5) * (vnoise(m / w, 300) - 0.5);
		strength *= 0.48;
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
	float drift = currents(g.m) * (1.0 - 0.5 * g.lake); // above all in the sea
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
	// Currents carry the shelf's silt out over the depths. In a lake no light comes back from below some twenty metres, so how deep it is from there on doesn't show.
	float down = sat(mix(log2(1.0 + d / 5.0) / 6.5, 1.0 - exp(-d / 8.0), g.lake) - 0.07 * drift);
	vec3 body = mix(shelf, deep, down) * (1.0 + 0.08 * drift);
	// Weed stands in beds, thick in the middle and thinning to single clumps, between where waves reach and where light ends.
	float beds = 0.6 * mosaic(g.m, 420.0, 350) + 0.25 * mosaic(g.m, 24.0, 351);
	float weed = 0.8 * g.lake * (1.0 - ice) * smoothstep(-0.05, 0.4, beds) * sat((g.depth - 0.6) / 1.5) * (1.0 - sat((g.depth - 4.0) / 5.0));
	vec3 c = mix(body, bedColour(g, weed), exp(-d / clarity));
	return mix(c, SILT * (1.0 + 0.3 * drift), 0.95 * silty(g));
}

void main() {
	mpp = 0.5 * uPixel; // two painted pixels to a height sample
	Ground g = ground();
	float shade = 1.0;
	outMatter = vec4(0.0, 1.0, 1.0, 0.0);
	outSward = vec4(0.5, 0.5, 0.0, 0.0);
	vec3 c = vec3(0.0);
	if (g.water < 0.999) {
		// On wide views, low hills are drawn less steep than mountains, or they would drown the ranges.
		float steeper = exaggeration() * mix(1.0, mix(0.45, 1.1, sm(g.metres / 1500.0)), smoothstep(60.0, 600.0, mpp));
		vec3 n = normalize(vec3(-g.grad * steeper, 1.0));
		c = lit(landColour(g, outMatter, outSward, shade) * shade, daylight(dot(n, SUN), n.z, 1.0 - g.shadow, g.sky), vec3(0.0));
	}
	if (g.water > 0.001) c = mix(c, waterColour(g) * (1.0 - 0.3 * g.shadow), g.water);
	outColour = vec4(shown(c), 1.0 - silty(g) - g.sand); // the alpha: at sea its surf, on land its share free of sand
}
`;

/** The first zoom whose tiles tell villages apart (LandUse.cs). */
export const VILLAGES = 5;

/** Paints the ground of tiles. */
export class Painter {
	private readonly mosaic = new WebGLRenderTarget(1024, 1024, {
		format: RedFormat,
		depthBuffer: false,
		generateMipmaps: true,
		minFilter: LinearMipmapLinearFilter,
		wrapS: RepeatWrapping,
		wrapT: RepeatWrapping
	});
	private readonly material = picture(paintFragment, {
		uElev: { value: null },
		uWet: { value: null },
		uNear: { value: null },
		uUsed: { value: null },
		uPixel: { value: 1 },
		uSun: { value: sunAt(0) }, // tiles are painted once, for the day
		uTrees: { value: 0 },
		uWild: { value: 0 },
		uMosaic: { value: this.mosaic.texture },
		uCorner: { value: null },
		uWave: { value: null },
		uLine: { value: null },
		uTowns: { value: new Float32Array(4 * TOWNS) }
	});

	constructor(
		private readonly easel: Easel,
		private readonly map: MapInfo,
		private readonly shared: Shared
	) {
		const { uFoliage, uSeason, uPast, uOnce, uBounds, uHere } = shared;
		Object.assign(this.material.uniforms, { uFoliage, uSeason, uPast, uOnce, uBounds, uHere });
		const mosaic = picture(mosaicFragment);
		easel.paint(mosaic, this.mosaic);
		mosaic.dispose();
	}

	/** Paints tile (z, x, y) into its textures. */
	paint(textures: TileTextures, [z, x, y]: Square): void {
		const { map } = this;
		const size = map.width / 2 ** z;
		const metres = map.kilometresPerUnit * 1000;
		const pixel = (size / map.tileSize) * metres;
		const corner: [number, number] = [x * size * metres, y * size * metres];
		const u = this.material.uniforms;
		u.uElev.value = textures.elev;
		u.uWet.value = textures.wet;
		u.uNear.value = textures.near;
		u.uUsed.value = textures.used;
		u.uPixel.value = pixel;
		u.uTrees.value = pixel < TREE_PIXEL ? 1 : 0;
		// Tiles too coarse to tell villages apart lie under the picture of realms and cleared land.
		u.uWild.value = z < VILLAGES && this.shared.uHistory.value ? 1 : 0;
		u.uCorner.value = corner;
		u.uWave.value = wrapped(...corner);
		u.uLine.value = [snowline(map, y * size), snowline(map, (y + 1) * size)];
		for (let k = 0; k < TOWNS; k++)
			(u.uTowns.value as Float32Array).set(textures.towns[k] ?? [0, 0, -1, 0], 4 * k);
		this.easel.paint(this.material, textures.paint);
	}

	destroy(): void {
		this.material.dispose();
		this.mosaic.dispose();
	}
}
