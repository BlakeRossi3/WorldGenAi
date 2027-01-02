import { BROOK } from '#lib/data/tiles.ts';
import {
	BufferAttribute,
	BufferGeometry,
	CustomBlending,
	GLSL3,
	OneFactor,
	OneMinusSrcAlphaFactor,
	RawShaderMaterial,
	ZeroFactor
} from 'three';
import { mistLibrary } from './mist.ts';
import { iceLibrary } from './seasons.ts';
import { airLibrary, heightLibrary, lightLibrary, placeLibrary, type Shared } from './space.ts';

/**
 * Animated water for the close-up (ZOOM-007): one GLSL library shared by the ocean, lake and river shaders, so they
 * differ in character (open-sea swell and surf, calm wind-rippled lakes, rivers flowing downstream) but are lit and
 * coloured the same way.
 *
 * Every pattern is periodic on PERIOD metres and evaluated at a position reduced modulo PERIOD per tile, so tiles join
 * exactly and float precision holds anywhere on the 2,000 km map. Waves smaller than a few screen pixels fade out and
 * their slopes widen the sun-glint lobe instead, so the sea shimmers without aliasing at every zoom.
 */

/** Metres after which every water pattern repeats (a power of two, so noise wavelengths divide it). */
export const PERIOD = 131072;

/** A position in metres reduced modulo PERIOD, in double precision. */
export const wrapped = (x: number, y: number) => [x % PERIOD, y % PERIOD];

/** GLSL shared by every water shader (and the terrain's): noise, resolution fades, and how water is lit. */
export const library = /* glsl */ `
const float TAU = 6.28318530718;
const float PERIOD = ${PERIOD}.0;
${lightLibrary}
const vec3 SKY = vec3(0.74, 0.83, 0.9);
const vec2 WIND = vec2(0.92, 0.39);            // wind towards the east-north-east, like the swell

uniform float uTime;  // seconds
uniform sampler2D uNoise; // noise.ts
uniform float uDrift; // metres the wind patterns have drifted (faster when zoomed out, so they always move)
uniform float uFlow;  // seconds of river current, faster when zoomed out so the current always moves
float mpp;                       // metres a device pixel covers here; set first thing in main()
vec3 view = vec3(0.0, 0.0, 1.0); // the way to the eye: straight up unless the view is tilted

vec2 hash22(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
}

// Gradient noise repeating every 'period' lattice cells; about -0.7..0.7.
float pnoise(vec2 p, float period) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	vec2 i0 = mod(i, period);
	vec2 i1 = mod(i + 1.0, period);
	float a = dot(hash22(i0), f);
	float b = dot(hash22(vec2(i1.x, i0.y)), f - vec2(1.0, 0.0));
	float c = dot(hash22(vec2(i0.x, i1.y)), f - vec2(0.0, 1.0));
	float d = dot(hash22(i1), f - 1.0);
	return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Noise at a position in metres with the given wavelength (a power of two, at most 8192), periodic on PERIOD.
float noiseAt(vec2 m, float wavelength) {
	return 1.7 * textureLod(uNoise, m / (16.0 * wavelength), 0.0).r - 0.85;
}

// Visible share of a feature 'wavelength' metres long: none below ~2.5 screen pixels, all from 6.
float resolved(float wavelength) {
	return smoothstep(2.5, 6.0, wavelength / mpp);
}

// Noise of a wavelength, faded out where it is too small to see and then not worked out at all.
float seenNoise(vec2 m, float wavelength) {
	float seen = resolved(wavelength);
	return seen > 0.0 ? seen * noiseAt(m, wavelength) : 0.0;
}

// Light on water of the colour 'body': slopes facing the sun scatter more light; the sky mirrored; sun glints from
// a Beckmann lobe whose width ('roughness', slope variance) also holds the waves too small to draw.
vec3 shadeWater(vec3 body, vec3 n, float roughness) {
	// Diffuse light and sky reflection use the slopes tripled: from above, a real sea shows its waves mostly through
	// the sky they mirror. Less so close by, where that would tip the mirrored sky over the horizon in crossing lines.
	vec3 s = normalize(vec3(n.xy * mix(1.5, 3.0, smoothstep(0.3, 3.0, mpp)), n.z));
	body *= 0.77 + 0.4 * dot(s, SUN);
	vec3 mirrored = reflect(-view, s);
	// A wave seen edge on turns towards the eye, and mirrors the horizon and never the sea: no flat patches.
	mirrored.z = 0.5 * (mirrored.z + sqrt(mirrored.z * mirrored.z + 0.05));
	float square = dot(s, view);
	square = min(0.5 * (square + sqrt(square * square + 0.1)), 1.0);
	vec3 colour = mix(body, skyTowards(mirrored), 0.02 + 0.98 * pow(1.0 - square, 3.0));
	vec3 h = normalize(SUN + view);
	float c = max(dot(n, h), 0.05);
	float tan2 = (1.0 - c * c) / (c * c);
	float glint = exp(-tan2 / (2.0 * roughness)) / (TAU * roughness * c * c * c * c);
	float bright = 0.05 * glint;
	return colour + mix(SKY, vec3(1.0, 0.96, 0.88), min(2.0 * bright, 1.0)) * bright / (1.0 + 1.3 * bright); // it dazzles, yet the waves still show
}

// Sunlight focused by the waves onto a shallow bed: bright lines where the noise crosses zero, never thinner than
// about a pixel (wider lines are dimmer, keeping the light they carry), gone by 2 m per pixel.
float caustics(vec2 m) {
	float a = noiseAt(m + vec2(0.7, 0.4) * uTime, 4.0);
	float b = noiseAt(m + vec2(-0.5, 0.6) * uTime, 2.0);
	float w = max(0.12, 0.9 * mpp); // the noise changes by ~0.6 per metre
	return (1.0 - smoothstep(0.0, w, abs(a + 0.7 * b))) * (0.12 / w) * (1.0 - smoothstep(0.7, 2.0, mpp));
}

// Foam texture: drifting, broken into clumps close up; an even tint when too small to see.
float foamTexture(vec2 m) {
	float f = 0.55 + 0.8 * noiseAt(m + vec2(0.35, -0.2) * uTime, 8.0) + 0.45 * noiseAt(m - vec2(0.5, 0.1) * uTime, 2.0);
	return mix(clamp(f, 0.0, 1.0), 0.6, smoothstep(1.5, 6.0, mpp));
}

uniform sampler2D uWeather;
// The weather map (weather.ts) at m metres.
vec4 weather(vec2 m) { return texture(uWeather, m / PERIOD); }

const vec3 FOAM = vec3(0.94, 0.96, 0.95);

// Light under drifting clouds at m (metres, periodic): fair-weather shadows kilometres wide (RENDER-018), gone close up,
// where one would fill the view, and from afar, where their repeating would show. The lower the sun, the farther they fall.
vec3 clouds(vec2 m) {
	float seen = smoothstep(4.0, 20.0, mpp) * (1.0 - smoothstep(40.0, 160.0, mpp));
	if (seen <= 0.0) return vec3(1.0);
	return mix(vec3(1.0), vec3(0.66, 0.72, 0.82), seen * weather(m - WIND * uDrift + 2000.0 * (SUN.xy / SUN.z - NOON.xy / NOON.z)).r);
}
`;

const riverVertex = /* glsl */ `
precision highp float;
precision highp int;
#define OPENS 40.0
in vec4 aPosition; // on the course, map units: whole part, then fraction, so nothing is lost to rounding
in vec4 aFlow;     // metres downstream from the source, across (±1: the banks), width m, how sharply it bends to +1's side
in vec2 aTangent;  // downstream direction
in vec2 aMouth;    // metres to the nearer end, where it leaves a lake or runs into water, and how many of its widths it has run
in vec2 aYears;    // when the river broke through here, and when the loop it left had silted up, 0 where that is no loop
in vec2 aWater;    // the water's height, m, or 0 while not known, and how much it foams
uniform sampler2D uElev;
uniform vec4 uPatch; // see terrain.ts
uniform vec3 uRect;
uniform float uYear;
uniform vec4 uTile;  // the tile's corner and width, map units, and metres in one
out vec4 vFlow;
out vec2 vTangent;
out vec3 vEdge;
out vec2 vUV;
out float vFoam;
out float vStill;
${heightLibrary}
${placeLibrary}
void main() {
	vec2 uv = (aPosition.xy - uTile.xy + aPosition.zw) / uTile.z;
	float metres = uTile.z * uTile.w;
	vec2 corner = uPatch.xy - uRect.xy * metres; // the tile's, from the point looked at
	// The water stands level across the river, at the height of the bed carved along its middle.
	// Beyond the tile's edge the engine tells it, or a fall across the edge would not meet the next tile's.
	vec2 off = abs(uv - 0.5);
	float h = max(off.x, off.y) > 0.505 && aWater.x > 0.0 ? aWater.x : heightAt(uElev, uv);
	place(corner + uv * metres, h);
	vFoam = aWater.y;
	// Drawn at true width, but never under about three device pixels, so rivers stay visible when zoomed out.
	// A river works its way through a neck within decades; the loop it leaves is a lake that narrows for centuries.
	bool loop = aYears.y > 0.0;
	float share = loop ? 1.0 - smoothstep(aYears.x, aYears.y, uYear) : smoothstep(aYears.x - OPENS, aYears.x + 0.5 * OPENS, uYear);
	vStill = loop ? smoothstep(aYears.x, aYears.x + OPENS, uYear) : 0.0;
	float halfWidth = share * max(0.5 * aFlow.z, 1.4 * vMpp * (1.0 - vStill));
	vUV = uv + vec2(-aTangent.y, aTangent.x) * aFlow.y * halfWidth / metres;
	gl_Position = lifted(place(corner + vUV * metres, h), 1.0 + 4.0 * uPatch.w * uLift + (2.0 + 4.0 * uPatch.w) * vFoam);
	vFlow = vec4(aFlow.xy, aFlow.z * share, aFlow.w);
	vTangent = aTangent;
	vEdge = vec3(2.0 * halfWidth, aMouth); // drawn width, metres to the nearer end, widths run
}
`;

const riverFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec4 vFlow;
in vec2 vTangent;
in vec3 vEdge;
in vec2 vUV;
in float vFoam; // how much it foams, 0 to 1
in float vStill; // 1 where it is a lake the river left behind
uniform vec3 uRect;
uniform float uMpp;
out vec4 outColour;
${library}
${airLibrary}
${mistLibrary}
${iceLibrary}
uniform sampler2D uWet;
uniform sampler2D uUsed;
uniform vec2 uWave;
uniform vec4 uPatch;

// Water's edge antialiased over ~1.5 screen pixels (in units of across), and the fade into the sea or lake at either end.
float edgeWidth() {
	return 1.5 / max(0.5 * vEdge.x / mpp, 1.5);
}
float mouth() {
	return smoothstep(0.0, 1.5 * vEdge.x, vEdge.y);
}

// Height (metres) of the flowing surface at p (downstream, across, in metres): boils and eddies drawn out along the
// current, down to ripples a metre across. Octaves under a few screen pixels fade out (see hiddenSlope).
float surfaceAt(vec2 p, float chop) {
	float h = 0.0;
	float lambda = 32.0;
	for (int i = 0; i < 6; i++) {
		h += chop * lambda * seenNoise(p * vec2(0.3, 1.0) + float(i) * 37.0, lambda);
		lambda *= 0.5;
	}
	return h;
}

// Slope variance of the octaves too small to draw: it widens the sun glint, so a distant river still glitters.
float hiddenSlope() {
	float hidden = 0.0;
	float lambda = 32.0;
	for (int i = 0; i < 6; i++) {
		hidden += (1.0 - resolved(lambda)) * 0.002;
		lambda *= 0.5;
	}
	return hidden;
}

// Noise whose features are at least 'size' metres across at any zoom: two power-of-two octaves crossfaded by the
// fractional octave, as mipmaps are, keeping their contrast.
float lodNoise(vec2 p, float size) {
	float l = log2(max(size, 1.0));
	float f = fract(l);
	float lambda = exp2(floor(l) + 1.0);
	// Each octave has its place whichever it is mixed with, or a line shows where the next pair takes over.
	vec2 at = p + 19.0 * floor(l);
	return mix(noiseAt(at, lambda), noiseAt(at + 19.0, lambda * 2.0), f) / sqrt(f * f + (1.0 - f) * (1.0 - f));
}

// Lines of foam and bubbles strung out along the current, broken into clumps, a few pixels wide at any zoom.
float foamLines(vec2 p, float width) {
	float size = max(0.3 * width, 10.0 * mpp);
	float ridge = 1.0 - min(abs(lodNoise(p * vec2(0.12, 1.0), size)) * 2.5, 1.0);
	return ridge * ridge * ridge * smoothstep(-0.1, 0.4, lodNoise(p * vec2(0.2, 1.0) + 7.0, 2.0 * size));
}

void main() {
	mpp = vMpp;
	view = normalize(vView);
	vec2 inside = (vUV - uRect.xy) / uRect.z; // each patch draws the stretch that crosses it
	vec2 seam = 1.5 * fwidth(inside); // no hairline shows between two
	if (any(lessThan(inside, -seam)) || any(greaterThan(inside, 1.0 + seam))) discard;
	float across = vFlow.y;
	float a = min(abs(across), 1.0);
	float width = vFlow.z;
	vec2 q = vec2(vFlow.x, across * 0.5 * width);
	// Pools and riffles alternate every six widths or so: deep, dark and smooth, then shallow, quick and broken.
	float riffle = smoothstep(0.15, 0.5, noiseAt(vec2(vEdge.z / 6.0, 0.5), 1.0));
	// How steep the water itself hangs: what it sinks from pixel to pixel over how far it runs.
	float fall = smoothstep(0.15, 0.4, length(vec2(dFdx(vHigh), dFdy(vHigh))) / (length(vec2(dFdx(vFlow.x), dFdy(vFlow.x))) + 1e-6));
	riffle = max(riffle, vFoam) * (1.0 - vStill);
	float speed = (0.6 + width / 150.0) * (1.0 + 0.4 * riffle) * (1.0 - vStill); // surface current in the middle, m/s
	float v = speed * (1.0 - 0.7 * a * a);                      // slower towards the banks
	float chop = 0.02 + 0.02 * riffle + 0.05 * vFoam;

	// The bed: deep outside a bend, where the current cuts its bank, and shallow inside, where it drops gravel. 0 at the
	// water's level, 1 in the middle of a straight reach; where it rises above the water lie bars, islands in broad rivers.
	float detail = smoothstep(3.0, 12.0, vEdge.x / mpp);
	float uneven = noiseAt(vec2(vEdge.z / 2.5, 0.8 * across), 1.0) + 0.5 * noiseAt(q, 16.0) * resolved(16.0);
	float deep = 1.0 - a * a + detail * (1.3 * (uneven - 0.12) - 2.4 * clamp(vFlow.w, -0.4, 0.4) * across);

	// Flow-map advection: two copies of the surface, half a cycle apart, are each carried at the local current for a
	// cycle and fade out as they restart, so the shear between the middle and the banks never tears the pattern. The
	// middle moves on continuously; only the shear resets.
	const float CYCLE = 8.0;
	float eps = max(0.25, mpp);
	vec2 slope = vec2(0.0);
	float lines = 0.0;
	float weights = 0.0;
	for (int k = 0; k < 2 && detail > 0.0; k++) {
		float phase = uFlow / CYCLE + 0.5 * float(k);
		float w = 1.0 - abs(2.0 * fract(phase) - 1.0);
		vec2 p = q - vec2((speed * floor(phase) + v * fract(phase)) * CYCLE, 0.0);
		float h = surfaceAt(p, chop);
		slope += w * vec2(surfaceAt(p + vec2(eps, 0.0), chop) - h, surfaceAt(p + vec2(0.0, eps), chop) - h) / eps;
		lines += w * foamLines(p, width);
		weights += w * w;
	}
	weights = max(weights, 1e-3);
	slope *= detail / sqrt(weights);
	vec2 g = slope.x * vTangent + slope.y * vec2(-vTangent.y, vTangent.x);
	vec3 n = normalize(vec3(-g, 1.0));
	float hidden = hiddenSlope() * (1.0 + 2.0 * riffle);

	// Shallow margins show the gravel bed, lit by caustics; the deep middle takes the river's green.
	vec2 carried = q - vec2(speed * uFlow, 0.0);
	float depth = (0.4 + width / 40.0) * max(deep, 0.0) * mix(1.3, 0.5, riffle);
	float stones = noiseAt(q, 8.0) + 0.6 * noiseAt(q, 2.0) * resolved(2.0) + 0.4 * noiseAt(q, 0.5) * resolved(0.5);
	vec3 bed = vec3(0.42, 0.38, 0.28) * (0.9 + 0.35 * stones);
	bed *= 1.0 + 0.8 * caustics(carried) * exp(-depth / 1.5);
	vec3 body = mix(mix(vec3(0.1, 0.22, 0.22), vec3(0.12, 0.17, 0.09), vStill), bed, exp(-depth / vec3(0.8, 1.5, 2.2))); // red fades first
	vec3 colour = shadeWater(body, n, 0.0015 + hidden);
	colour = mix(colour, SKY, clamp(hidden * 6.0, 0.0, 0.14));

	// Foam: white water over the riffles, lines of it carried on down the current (more on big rivers), and a fringe
	// where the current drags along the banks.
	float white = riffle * riffle * smoothstep(0.6, 0.95, foamTexture(carried * vec2(0.3, 1.0)) + 0.2 * length(slope) / chop);
	float bank = smoothstep(0.25, 0.0, deep) * 0.5 * foamTexture(carried);
	vec2 churned = vec2(0.35 * carried.x - 2.0 * uTime, carried.y);
	float clumps = 0.5 + 0.7 * noiseAt(churned, 6.0) + 0.5 * noiseAt(churned, 2.0) * resolved(2.0) + 0.4 * noiseAt(churned, 0.7) * resolved(0.7);
	white += 1.5 * smoothstep(1.1 - 0.9 * vFoam, 1.45 - 0.7 * vFoam, clumps);
	float foam = clamp((lines / sqrt(weights) * (0.35 + width / 600.0) + 0.7 * white) * detail + bank, 0.0, 1.0);
	colour = mix(colour, FOAM, foam);
	// Over a fall it comes down in strands, thinner towards the sides, with dark wet rock between them.
	vec2 s = vec2(0.25 * vHigh + 3.0 * uTime, q.y);
	float strands = noiseAt(s * vec2(0.3, 1.0), 4.0) + 0.7 * noiseAt(s, 1.4) * resolved(1.4) + 0.5 * noiseAt(s, 0.5) * resolved(0.5);
	float sheet = smoothstep(-0.35, 0.45, strands + 0.75 - 1.1 * a * a);
	colour = mix(colour, mix(vec3(0.16, 0.2, 0.2), FOAM * (0.85 + 0.25 * strands), sheet), fall);

	// Rivers freeze after the lakes, from the banks, and not where they fall.
	float ice = frozen(vUV.y, vHigh, texture(uWet, vUV).a * 4080.0) * (1.0 - fall);
	ice = smoothstep(0.0, 0.1, ice - 0.75 + 0.5 * a * a - 0.3 * riffle - width / 1000.0 - 0.3 * uneven);
	if (ice > 0.0) colour = mix(colour, iceAt(uWave + vUV * 256.0 * uPatch.w), ice);

	// Bars of gravel and sand, wet at the water's edge; grass takes them from the land.
	float dry = smoothstep(-1.0, 1.0, -deep / max(fwidth(deep), 1e-4)) * (1.0 - fall);
	vec3 gravel = vec3(0.62, 0.57, 0.47) * (0.9 + 0.3 * stones) * mix(0.62, 1.0, smoothstep(0.0, 0.12, -deep));
	colour = mix(colour, gravel, dry);
	float water = 1.0 - smoothstep(1.0 - edgeWidth(), 1.0, abs(across));
	water *= 1.0 - dry * smoothstep(0.55, 0.95, a + 0.5 * uneven);
	water *= 1.0 - smoothstep(50.0, 52.0, 255.0 * texture(uUsed, vUV).b); // glaciers bury it
	water *= 1.0 - fall * smoothstep(0.75, 1.0, a + 0.3 * strands); // frayed at the sides
	colour = misty(colour, vUV, uWave + vUV * 256.0 * uPatch.w, 1.0, texture(uWet, vUV).a);
	// What is too narrow to see from here fades out.
	water *= mix(smoothstep(0.1, 1.5, width / mpp), 1.0, smoothstep(12.0, 15.0, width) * (1.0 - vStill));
	outColour = vec4(air(shown(colour), uMpp), 1.0) * water * mouth();
}
`;

/**
 * The clock all water shares: time, wind drift and current, advanced once per frame by `seconds` at `metresPerPixel`
 * (device pixels).
 */
export function tickWater(shared: Shared, seconds: number, metresPerPixel: number): void {
	shared.uTime.value += seconds;
	shared.uDrift.value += seconds * metresPerPixel * 4; // wind patterns cross ~4 pixels a second at any zoom
	shared.uFlow.value += seconds * Math.max(3, 8 * metresPerPixel); // a current crosses ~6 pixels a second at any zoom
}

/** Lays water over its bed, and lets shadows fall on both alike (finish.ts). */
export const onWater = {
	blending: CustomBlending,
	blendSrc: OneFactor,
	blendDst: OneMinusSrcAlphaFactor,
	blendSrcAlpha: ZeroFactor,
	blendDstAlpha: OneFactor
};

/** The rivers' material for one patch; `uniforms` are the patch's (terrain.ts) with the tile's square in uTile. */
export const riverMaterial = (uniforms: RawShaderMaterial['uniforms']) =>
	new RawShaderMaterial({
		glslVersion: GLSL3,
		vertexShader: riverVertex,
		fragmentShader: riverFragment,
		uniforms,
		transparent: true,
		...onWater,
		depthWrite: false,
		side: 2
	});

/**
 * River strips as flat vertex arrays: two vertices per course point, on the course; the vertex shader moves them to its
 * left bank, then its right.
 */
export interface RiverStrips {
	position: number[];
	/** Metres downstream, across, width, and how sharply the course bends to the side across points to, in widths. */
	flow: number[];
	tangent: number[];
	/** Metres to the nearer end, and how many of its widths it has run. */
	mouth: number[];
	/** See riverVertex's aYears. */
	years: number[];
	index: number[];
}

/** A river's course, or a loop's that one left. */
export interface Course {
	/** Flat x, y, strength, map units. */
	points: number[];
	/** Where a river broke through, from point to point, and when. */
	necks?: { from: number; to: number; year: number }[];
	/** Of a loop: when its river left it, and when it had silted up. */
	year?: number;
	silted?: number;
}

/** Years before any history. */
const EVER = -1e4;
/** Years in which the ends of a loop fill up. */
const PLUGGED = 60;

/** What aYears says at `at` points along a course of `last` points. */
function years({ necks, year = 0, silted }: Course, at: number, last: number): [number, number] {
	if (silted) {
		// The ends fill up first, which leaves a crescent.
		const t = Math.min(1, Math.min(at, last - at) / 2);
		return [year, year + PLUGGED + (silted - year - PLUGGED) * t];
	}
	return [necks?.find(({ from, to }) => at > from && at < to)?.year ?? EVER, 0];
}

/**
 * Builds strips along river courses ([x, y, strength] points in map units), with a pair of vertices at `steps` (shares of the way) from each point to the next.
 * Rivers are min(400, 15 × strength^1.5) m wide.
 */
export function riverStrips(
	rivers: Course[],
	metresPerUnit: number,
	steps: readonly number[]
): RiverStrips {
	const out: RiverStrips = {
		position: [],
		flow: [],
		tangent: [],
		mouth: [],
		years: [],
		index: []
	};
	for (const river of rivers) {
		// Measured alike whatever the steps, or the water of far tiles would not go on into that of near ones.
		const fine = subdivide(river.points, STEPS);
		const wide = (k: number) => Math.min(400, 15 * fine[3 * k + 2] ** 1.5);
		const [run, widths] = [[0], [0]];
		for (let k = 1; k < fine.length / 3; k++) {
			const [dx, dy] = [0, 1].map((axis) => fine[3 * k + axis] - fine[3 * k + axis - 3]);
			const step = Math.hypot(dx, dy) * metresPerUnit;
			run.push(run[k - 1] + step);
			widths.push(widths[k - 1] + (2 * step) / (wide(k) + wide(k - 1)));
		}
		const every = STEPS.length / steps.length;
		const last = river.points.length / 3 - 1;
		const along = run[run.length - 1];
		strip(
			out,
			Array.from({ length: last * steps.length + 1 }, (_, n) => {
				const k = n * every;
				return {
					x: fine[3 * k],
					y: fine[3 * k + 1],
					width: wide(k),
					along: run[k],
					widths: widths[k],
					mouth: river.silted ? Infinity : Math.min(run[k], along - run[k]),
					years: years(river, Math.floor(n / steps.length) + steps[n % steps.length], last)
				};
			}),
			metresPerUnit
		);
	}
	return out;
}

/** Adds the strip through the points of one course to `out`: x and y in map units, the rest metres. */
function strip(
	out: RiverStrips,
	points: {
		x: number;
		y: number;
		width: number;
		along: number;
		widths?: number;
		mouth: number;
		years?: [number, number];
	}[],
	metresPerUnit: number
): void {
	const first = out.position.length / 4;
	points.forEach(({ x, y, width, along, widths = along / width, mouth, years = [EVER, 0] }, k) => {
		const [a, b] = [points[Math.max(0, k - 1)], points[Math.min(points.length - 1, k + 1)]];
		const [dx, dy] = [b.x - a.x, b.y - a.y];
		const length = Math.hypot(dx, dy) || 1;
		const [ux, uy] = [x - a.x, y - a.y];
		const turn = (ux * dy - uy * dx) / (Math.hypot(ux, uy) * length || 1); // the sine of half the turn
		const bend = (4 * turn * width) / (length * metresPerUnit);
		for (const side of [1, -1]) {
			const [ix, iy] = [Math.floor(x), Math.floor(y)];
			out.position.push(ix, iy, x - ix, y - iy);
			out.flow.push(along, side, width, bend);
			out.tangent.push(dx / length, dy / length);
			out.mouth.push(Math.min(mouth, 1e6), widths);
			out.years.push(...years);
		}
		if (k > 0) {
			const v = first + 2 * k;
			out.index.push(v - 2, v - 1, v, v - 1, v + 1, v);
		}
	});
}

/** The strips' vertices, with how high the water stands and how much it foams (metres, 0 to 1), as riverVertex reads them. */
const attributes = (strips: RiverStrips, water: number[]): Record<string, BufferAttribute> => {
	const attribute = (values: number[], size: number) =>
		new BufferAttribute(new Float32Array(values), size);
	return {
		aPosition: attribute(strips.position, 4),
		aFlow: attribute(strips.flow, 4),
		aTangent: attribute(strips.tangent, 2),
		aMouth: attribute(strips.mouth, 2),
		aYears: attribute(strips.years, 2),
		aWater: attribute(water, 2)
	};
};

/** The brooks of the tile whose corner lies at (x, y) and which is `size` wide, map units; null if it has none. */
export function brookGeometry(
	brooks: Float32Array[],
	x: number,
	y: number,
	size: number,
	metresPerUnit: number
): BufferGeometry | null {
	if (!brooks.length) return null;
	const strips: RiverStrips = {
		position: [],
		flow: [],
		tangent: [],
		mouth: [],
		years: [],
		index: []
	};
	const water: number[] = [];
	for (const run of brooks) {
		// A point more between any two, on the curve through them.
		const points = Array.from({ length: (2 * run.length) / BROOK - 1 }, (_, n) => {
			const at = (k: number, v: number) =>
				run[Math.min(Math.max(k * BROOK, 0), run.length - BROOK) + v];
			const k = n >> 1;
			const [across, down, width, height, along] = [0, 1, 2, 3, 4].map((v) =>
				n % 2 ? (9 * (at(k, v) + at(k + 1, v)) - at(k - 1, v) - at(k + 2, v)) / 16 : at(k, v)
			);
			return { x: x + across * size, y: y + down * size, width, height, along, mouth: along };
		});
		strip(strips, points, metresPerUnit);
		points.forEach(({ height, along }, k) => {
			const next = points[k + 1] ?? points[k];
			const foam = Math.min(1, (4 * (height - next.height)) / (next.along - along || 1));
			water.push(height, foam, height, foam);
		});
	}
	const geometry = new BufferGeometry();
	for (const [name, a] of Object.entries(attributes(strips, water))) geometry.setAttribute(name, a);
	geometry.setIndex(strips.index);
	return geometry;
}

/** Side of the squares riverIndex sorts river stretches into, map units: a zoom-5 tile. */
const SQUARE = 50;

/** The rivers of the world, handed out tile by tile. */
export class Rivers {
	private readonly attributes: Record<string, BufferAttribute>;
	private readonly strips: RiverStrips;
	/** First index of every quad reaching each square, by square. */
	private readonly squares = new Map<string, number[]>();

	constructor(
		rivers: Course[],
		metresPerUnit: number,
		private readonly steps: readonly number[]
	) {
		const strips = (this.strips = riverStrips(rivers, metresPerUnit, steps));
		this.attributes = attributes(
			strips,
			strips.tangent.map(() => 0)
		);
		for (let q = 0; q < strips.index.length; q += 6) {
			const { left, top, right, bottom } = this.box(q, 0);
			for (let j = Math.floor(top / SQUARE); j <= Math.floor(bottom / SQUARE); j++)
				for (let i = Math.floor(left / SQUARE); i <= Math.floor(right / SQUARE); i++) {
					const key = `${i},${j}`;
					if (!this.squares.has(key)) this.squares.set(key, []);
					this.squares.get(key)!.push(q);
				}
		}
	}

	/** Takes the `levels` loadRiverLevels gives: how high the water stands, and how much it foams where it runs steeply. */
	level(levels: number[][]): void {
		const water = this.attributes.aWater;
		const along = (v: number) => this.strips.flow[4 * v]; // metres from the source
		let v = 0;
		for (const river of levels) {
			let foam = 0; // carried on down the river, dying away
			for (let k = 0; k < river.length; k++) {
				const last = k + 1 === river.length;
				const drop = last ? 0 : river[k] - river[k + 1];
				const slope = last ? 0 : drop / (along(v + 2 * this.steps.length) - along(v));
				for (const t of last ? [0] : this.steps) {
					const fallen = drop > LEAST_FALL && t > 0;
					if (k + t > 0) foam *= Math.exp((along(v - 2) - along(v)) / 35);
					foam = Math.max(
						foam,
						Math.min(1, fallen && t === this.steps[1] ? drop / 12 : 4 * slope - 0.05)
					);
					for (let bank = 0; bank < 2; bank++)
						water.setXY(v++, river[k] - drop * (fallen ? 1 : t), foam);
				}
			}
		}
		water.needsUpdate = true;
	}

	/** Geometry of the river stretches within `margin` of the square at (x, y), `size` wide (map units); null if none. */
	within(x: number, y: number, size: number, margin: number): BufferGeometry | null {
		const quads = new Set<number>();
		for (
			let j = Math.floor((y - margin) / SQUARE);
			j <= Math.floor((y + size + margin) / SQUARE);
			j++
		)
			for (
				let i = Math.floor((x - margin) / SQUARE);
				i <= Math.floor((x + size + margin) / SQUARE);
				i++
			)
				for (const q of this.squares.get(`${i},${j}`) ?? []) {
					const b = this.box(q, margin);
					if (b.left <= x + size && b.right >= x && b.top <= y + size && b.bottom >= y)
						quads.add(q);
				}
		if (!quads.size) return null;
		const geometry = new BufferGeometry();
		for (const [name, a] of Object.entries(this.attributes)) geometry.setAttribute(name, a);
		geometry.setIndex(
			[...quads].sort((a, b) => a - b).flatMap((q) => this.strips.index.slice(q, q + 6))
		);
		return geometry;
	}

	/** The box around quad `q`'s two course points, `margin` wider. */
	private box(q: number, margin: number) {
		const at = (v: number, k: number) =>
			this.strips.position[v * 4 + k] + this.strips.position[v * 4 + k + 2];
		const [a, b] = [this.strips.index[q], this.strips.index[q + 2]];
		return {
			left: Math.min(at(a, 0), at(b, 0)) - margin,
			right: Math.max(at(a, 0), at(b, 0)) + margin,
			top: Math.min(at(a, 1), at(b, 1)) - margin,
			bottom: Math.max(at(a, 1), at(b, 1)) + margin
		};
	}
}

/**
 * Shares of the way between two points of a course where rivers are drawn from. The first two lie close together, for between
 * them the engine lets a river fall (TerrainDetail).
 */
export const STEPS = [0, 0.1, 0.4, 0.7] as const;

/** Metres a river drops from one point of its course to the next from which it falls (TerrainDetail). */
const LEAST_FALL = 6;

/**
 * Catmull-Rom through every [x, y, strength] point, read at `steps` (shares) of the way to the next: the course's corners
 * vanish close up while it stays within metres of the engine's course, well inside the valley carved along it.
 */
export function subdivide(path: number[], steps: readonly number[]): number[] {
	const n = path.length / 3;
	const at = (i: number, k: number) => path[Math.max(0, Math.min(n - 1, i)) * 3 + k];
	const out: number[] = [];
	for (let i = 0; i < n - 1; i++) {
		for (const t of steps) {
			for (let k = 0; k < 3; k++) {
				const [p0, p1, p2, p3] = [at(i - 1, k), at(i, k), at(i + 1, k), at(i + 2, k)];
				out.push(
					0.5 *
						(2 * p1 +
							(p2 - p0) * t +
							(2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
							(3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
				);
			}
		}
	}
	out.push(...path.slice(-3));
	return out;
}
