import { Geometry, Mesh, Shader, UniformGroup, type Texture } from 'pixi.js';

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

const GRAVITY = 9.81;

/** One sine wave: integer wave numbers across PERIOD (so it is periodic), frequency, and slopes per water body. */
export interface Wave {
	/** Wave numbers: whole cycles across PERIOD in x and y. */
	a: number;
	b: number;
	wavelength: number;
	hertz: number;
	oceanSlope: number;
	lakeSlope: number;
}

// Two waves per band, spread to either side of the wind (east-north-east) as a real sea is, from 260 m swell down to
// 2 m chop; lakes keep only the short wind ripples. [wavelength m, direction ° (0 = east, y down), ocean, lake slope]
const spectrum: [number, number, number, number][] = [
	[260, 12, 0.03, 0],
	[230, 48, 0.025, 0],
	[170, -20, 0.035, 0],
	[140, 35, 0.035, 0],
	[105, 70, 0.04, 0],
	[90, 0, 0.045, 0],
	[66, 27, 0.05, 0],
	[58, -45, 0.04, 0],
	[42, 55, 0.05, 0],
	[37, 8, 0.055, 0],
	[27, -28, 0.055, 0.012],
	[24, 40, 0.055, 0.015],
	[17, 80, 0.05, 0.025],
	[15, 15, 0.055, 0.03],
	[11, -50, 0.05, 0.04],
	[9.4, 30, 0.05, 0.04],
	[7, 62, 0.045, 0.05],
	[6, -10, 0.045, 0.05],
	[4.4, 45, 0.04, 0.05],
	[3.7, -35, 0.04, 0.045],
	[2.7, 20, 0.035, 0.045],
	[2.2, 75, 0.035, 0.04]
];

/** The wave set: each wave snapped to the nearest periodic wave vector, with deep-water dispersion ω = √(g k). */
export function waveTable(): Wave[] {
	return spectrum.map(([length, degrees, oceanSlope, lakeSlope]) => {
		const n = PERIOD / length;
		const angle = (degrees * Math.PI) / 180;
		const a = Math.round(n * Math.cos(angle));
		const b = Math.round(n * Math.sin(angle));
		const wavelength = PERIOD / Math.hypot(a, b);
		const hertz = Math.sqrt((GRAVITY * 2 * Math.PI) / wavelength) / (2 * Math.PI);
		return { a, b, wavelength, hertz, oceanSlope, lakeSlope };
	});
}

const glslFloat = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);

const library = /* glsl */ `
const float TAU = 6.28318530718;
const float PERIOD = ${glslFloat(PERIOD)};
const vec3 SUN = vec3(-0.5, -0.5, 0.70710678); // north-west, 45 degrees up: the same light as the hillshade
const vec3 SKY = vec3(0.74, 0.83, 0.9);
const vec2 WIND = vec2(0.92, 0.39);            // wind towards the east-north-east, like the swell

uniform float uTime;  // seconds
uniform float uDrift; // metres the wind patterns have drifted (faster when zoomed out, so they always move)
uniform float uMpp;   // metres per device pixel
uniform float uFlow;  // seconds of river current, faster when zoomed out so the current always moves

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

// Noise at a position in metres with the given wavelength (a power of two), periodic on PERIOD.
float noiseAt(vec2 m, float wavelength) {
	return pnoise(m / wavelength, PERIOD / wavelength);
}

// Visible share of a feature 'wavelength' metres long: none below ~2.5 screen pixels, all from 6.
float resolved(float wavelength) {
	return smoothstep(2.5, 6.0, wavelength / uMpp);
}

// Light through the water column: the bed shows through shallow water (red fades first), deep water takes its own
// colour; slopes facing the sun scatter more light; Fresnel sky reflection; sun glints from a Beckmann lobe whose
// width ('roughness', slope variance) also holds the waves too small to draw.
vec3 shadeWater(vec3 bed, float depth, vec3 extinction, vec3 deep, vec3 n, float roughness) {
	vec3 body = mix(deep, bed, exp(-depth / extinction));
	// Diffuse light and sky reflection use the slopes tripled: from above, a real sea shows its waves mostly through
	// the sky they mirror, which a top-down camera with one sky colour would otherwise lose.
	vec3 s = normalize(vec3(n.xy * 3.0, n.z));
	body *= 0.72 + 0.4 * dot(s, SUN);
	vec3 colour = mix(body, SKY, 0.02 + 0.98 * pow(1.0 - s.z, 3.0));
	vec3 h = normalize(SUN + vec3(0.0, 0.0, 1.0));
	float c = max(dot(n, h), 0.05);
	float tan2 = (1.0 - c * c) / (c * c);
	float glint = exp(-tan2 / (2.0 * roughness)) / (TAU * roughness * c * c * c * c);
	return colour + vec3(1.0, 0.96, 0.88) * min(glint * 0.05, 2.5);
}

// Sunlight focused by the waves onto a shallow bed: bright lines where the noise crosses zero, never thinner than
// about a pixel (wider lines are dimmer, keeping the light they carry), gone by 2 m per pixel.
float caustics(vec2 m) {
	float a = noiseAt(m + vec2(0.7, 0.4) * uTime, 4.0);
	float b = noiseAt(m + vec2(-0.5, 0.6) * uTime, 2.0);
	float w = max(0.12, 0.9 * uMpp); // the noise changes by ~0.6 per metre
	return (1.0 - smoothstep(0.0, w, abs(a + 0.7 * b))) * (0.12 / w) * (1.0 - smoothstep(0.7, 2.0, uMpp));
}

// Foam texture: drifting, broken into clumps close up; an even tint when too small to see.
float foamTexture(vec2 m) {
	float f = 0.55 + 0.8 * noiseAt(m + vec2(0.35, -0.2) * uTime, 8.0) + 0.45 * noiseAt(m - vec2(0.5, 0.1) * uTime, 2.0);
	return mix(clamp(f, 0.0, 1.0), 0.6, smoothstep(1.5, 6.0, uMpp));
}

const vec3 FOAM = vec3(0.94, 0.96, 0.95);
`;

const vertex = /* glsl */ `
in vec2 aPosition;
in vec2 aUV;
in vec2 aWave;
out vec2 vUV;
out vec2 vWave;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
	mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
	vUV = aUV;
	vWave = aWave;
}
`;

// The wave sum, unrolled with the table baked in as constants.
function waveSum(waves: Wave[]): string {
	const calls = waves.map(
		(w) =>
			`\twave(m, vec2(${glslFloat(w.a)}, ${glslFloat(w.b)}), ${w.hertz.toFixed(6)}, ${w.wavelength.toFixed(4)}, mix(${glslFloat(w.oceanSlope)} * ${w.wavelength > 30 ? 'swell' : 'chop'}, ${glslFloat(w.lakeSlope)} * gust, lake), g, hidden);`
	);
	return /* glsl */ `
void wave(vec2 m, vec2 ab, float hertz, float wavelength, float slope, inout vec2 g, inout float hidden) {
	float seen = resolved(wavelength);
	float phase = TAU * fract(dot(ab, m * (1.0 / PERIOD)) - hertz * uTime);
	g -= (slope * seen * sin(phase) / length(ab)) * ab;
	hidden += (1.0 - seen) * slope * slope * 0.5;
}

// Surface slope at m (metres), and the slope variance of the waves too small to draw. Waves come in groups: their
// strength swells and fades in patches that travel with them.
vec2 waveSlope(vec2 m, float lake, float gust, out float hidden) {
	vec2 g = vec2(0.0);
	hidden = 0.0;
	float swell = 0.45 + 1.1 * clamp(noiseAt(m - WIND * uTime * 6.0, 1024.0) + 0.5, 0.0, 1.0);
	float chop = 0.35 * gust + 0.4 * clamp(noiseAt(m - WIND * uTime * 3.0, 128.0) + 0.6, 0.0, 1.2);
${calls.join('\n')}
	return g;
}
`;
}

const tileFragment = (waves: Wave[]) => /* glsl */ `
in vec2 vUV;
in vec2 vWave;
out vec4 finalColor;
uniform sampler2D uLand;  // terrain colour; the bed under water
uniform sampler2D uWater; // r ocean, g lake, b sqrt(depth / 1250 m)
${library}
${waveSum(waves)}

void main() {
	vec4 land = texture(uLand, vUV);
	vec4 data = texture(uWater, vUV);
	float water = smoothstep(0.3, 0.7, data.r + data.g);
	if (water < 0.004) discard;
	float lake = data.g / max(data.r + data.g, 0.001);
	float depth = data.b * data.b * 1250.0;
	vec2 m = vWave;

	// Wind: drifting slicks on the sea, gusts (cat's paws) sweeping across lakes.
	float slick = noiseAt(m + WIND * uDrift, 8192.0) + 0.5 * noiseAt(m + WIND * uDrift * 1.4, 4096.0);
	float gust = 0.3 + 1.1 * clamp(noiseAt(m - WIND * uTime * 5.0, 512.0) + noiseAt(m - WIND * uDrift, 4096.0) + 0.5, 0.0, 1.0);
	float hidden;
	vec2 g = waveSlope(m, lake, gust, hidden);
	vec3 n = normalize(vec3(-g, 1.0));
	float roughness = 0.0012 + hidden * (1.0 + 0.5 * slick * (1.0 - lake));

	vec3 bed = land.rgb * (1.0 + 0.9 * caustics(m) * exp(-depth / 3.0) * (1.0 - 0.6 * lake));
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
	float whitecap = smoothstep(0.25, 0.36, length(g)) * (1.0 - lake);
	float foam = clamp((swash + surf + whitecap) * foamTexture(m), 0.0, 1.0);
	colour = mix(colour, FOAM, foam * 0.9);

	finalColor = vec4(colour, 1.0) * water; // over the tile's land sprite (and the rivers running into the water)
}
`;

/** How far past each bank the river strip reaches, in half-widths, to darken the wet ground along it. */
export const RIVER_MARGIN = 1.4;

const riverVertex = /* glsl */ `
in vec2 aPosition;
in vec3 aFlow;    // metres downstream from the source, across (±1 at the banks, ±RIVER_MARGIN at the strip's edge), width m
in vec2 aTangent; // downstream direction
in vec2 aEdge;    // drawn width in metres (never under a pixel or so), metres left to the mouth
out vec3 vFlow;
out vec2 vTangent;
out vec2 vEdge;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
	mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
	vFlow = aFlow;
	vTangent = aTangent;
	vEdge = aEdge;
}
`;

const riverInputs = /* glsl */ `
in vec3 vFlow;
in vec2 vTangent;
in vec2 vEdge;
out vec4 finalColor;
${library}
const float MARGIN = ${glslFloat(RIVER_MARGIN)};

// Water's edge antialiased over ~1.5 screen pixels (in units of across), and the fade into the sea or lake at the mouth.
float edgeWidth() {
	return 1.5 / max(0.5 * vEdge.x / uMpp, 1.5);
}
float mouth() {
	return smoothstep(0.0, 1.5 * vEdge.x, vEdge.y);
}
`;

// First pass, under every river: the ground along the banks darkened by wet soil, so tributaries' margins never cover
// the river they join.
const marginFragment = /* glsl */ `
${riverInputs}
void main() {
	float wet = 0.24 * (1.0 - smoothstep(1.0 - edgeWidth(), MARGIN, abs(vFlow.y))) * mouth();
	finalColor = vec4(0.0, 0.0, 0.0, wet);
}
`;

const riverFragment = /* glsl */ `
${riverInputs}

// Height (metres) of the flowing surface at p (downstream, across, in metres): boils and eddies drawn out along the
// current, down to ripples a metre across. Octaves under a few screen pixels fade out (see hiddenSlope).
float surfaceAt(vec2 p, float chop) {
	float h = 0.0;
	float lambda = 32.0;
	for (int i = 0; i < 6; i++) {
		h += chop * lambda * resolved(lambda) * noiseAt(p * vec2(0.3, 1.0) + float(i) * 37.0, lambda);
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
	return mix(noiseAt(p, lambda), noiseAt(p + 19.0, lambda * 2.0), f) / sqrt(f * f + (1.0 - f) * (1.0 - f));
}

// Lines of foam and bubbles strung out along the current, broken into clumps, a few pixels wide at any zoom.
float foamLines(vec2 p, float width) {
	float size = max(0.3 * width, 10.0 * uMpp);
	float ridge = 1.0 - min(abs(lodNoise(p * vec2(0.12, 1.0), size)) * 2.5, 1.0);
	return ridge * ridge * ridge * smoothstep(-0.1, 0.4, lodNoise(p * vec2(0.2, 1.0) + 7.0, 2.0 * size));
}

void main() {
	float across = vFlow.y;
	float a = min(abs(across), 1.0);
	float width = vFlow.z;
	vec2 q = vec2(vFlow.x, across * 0.5 * width);
	// Pools and riffles alternate every six widths or so: deep, dark and smooth, then shallow, quick and broken.
	float riffle = smoothstep(0.15, 0.5, noiseAt(vec2(vFlow.x / (6.0 * width), 0.5), 1.0));
	float speed = (0.6 + width / 150.0) * (1.0 + 0.4 * riffle); // surface current in the middle, m/s
	float v = speed * (1.0 - 0.7 * a * a);                      // slower towards the banks
	float chop = 0.02 + 0.02 * riffle;

	// Flow-map advection: two copies of the surface, half a cycle apart, are each carried at the local current for a
	// cycle and fade out as they restart, so the shear between the middle and the banks never tears the pattern. The
	// middle moves on continuously; only the shear resets.
	const float CYCLE = 8.0;
	float eps = max(0.25, uMpp);
	vec2 slope = vec2(0.0);
	float lines = 0.0;
	float weights = 0.0;
	for (int k = 0; k < 2; k++) {
		float phase = uFlow / CYCLE + 0.5 * float(k);
		float w = 1.0 - abs(2.0 * fract(phase) - 1.0);
		vec2 p = q - vec2((speed * floor(phase) + v * fract(phase)) * CYCLE, 0.0);
		float h = surfaceAt(p, chop);
		slope += w * vec2(surfaceAt(p + vec2(eps, 0.0), chop) - h, surfaceAt(p + vec2(0.0, eps), chop) - h) / eps;
		lines += w * foamLines(p, width);
		weights += w * w;
	}
	slope /= sqrt(weights);
	vec2 g = slope.x * vTangent + slope.y * vec2(-vTangent.y, vTangent.x);
	vec3 n = normalize(vec3(-g, 1.0));
	float hidden = hiddenSlope() * (1.0 + 2.0 * riffle);

	// Shallow margins show the gravel bed, lit by caustics; the deep middle takes the river's green.
	vec2 carried = q - vec2(speed * uFlow, 0.0);
	float depth = (0.4 + width / 40.0) * (1.0 - a * a) * mix(1.3, 0.5, riffle);
	float stones = noiseAt(q, 8.0) + 0.6 * noiseAt(q, 2.0) * resolved(2.0) + 0.4 * noiseAt(q, 0.5) * resolved(0.5);
	vec3 bed = vec3(0.42, 0.38, 0.28) * (0.9 + 0.35 * stones);
	bed *= 1.0 + 0.8 * caustics(carried) * exp(-depth / 1.5);
	vec3 colour = shadeWater(bed, depth, vec3(0.8, 1.5, 2.2), vec3(0.1, 0.22, 0.22), n, 0.0015 + hidden);
	colour = mix(colour, SKY, clamp(hidden * 6.0, 0.0, 0.14));

	// Foam: white water over the riffles, lines of it carried on down the current (more on big rivers), and a fringe
	// where the current drags along the banks.
	// Detail on the current fades out as the river narrows to a few pixels, leaving it a clean line.
	float detail = smoothstep(3.0, 12.0, vEdge.x / uMpp);
	float white = riffle * riffle * smoothstep(0.6, 0.95, foamTexture(carried * vec2(0.3, 1.0)) + 0.2 * length(slope) / chop);
	float bank = smoothstep(0.8, 1.0, a) * 0.5 * foamTexture(carried);
	float foam = clamp((lines / sqrt(weights) * (0.35 + width / 600.0) + 0.7 * white) * detail + bank, 0.0, 1.0);
	colour = mix(colour, FOAM, foam);

	float water = 1.0 - smoothstep(1.0 - edgeWidth(), 1.0, abs(across));
	finalColor = vec4(colour, 1.0) * water * mouth();
}
`;

const gl = (vertexSrc: string, fragment: string) => ({
	vertex: vertexSrc,
	fragment,
	preferredFragmentPrecision: 'highp' as const
});

/** The clock all water shares: time, wind drift and resolution, updated once per frame. */
export class WaterClock {
	readonly uniforms = new UniformGroup({
		uTime: { value: 0, type: 'f32' },
		uDrift: { value: 0, type: 'f32' },
		uMpp: { value: 1, type: 'f32' },
		uFlow: { value: 0, type: 'f32' }
	});

	/** Advances by `seconds` at `metresPerPixel` (device pixels). */
	tick(seconds: number, metresPerPixel: number): void {
		const u = this.uniforms.uniforms;
		u.uTime += seconds;
		u.uDrift += seconds * metresPerPixel * 4; // wind patterns cross ~4 pixels a second at any zoom
		u.uMpp = metresPerPixel;
		u.uFlow += seconds * Math.max(3, 8 * metresPerPixel); // a current crosses ~6 pixels a second at any zoom
	}
}

const tileProgram = { gl: gl(vertex, tileFragment(waveTable())) };
const riverPrograms = [gl(riverVertex, marginFragment), gl(riverVertex, riverFragment)];

/**
 * A terrain tile's animated sea and lakes: a quad over the tile's square of the map (`x`, `y`, `size` in map units),
 * drawn where `water` says so, over the bed in `land`, and transparent elsewhere.
 */
export function tileMesh(
	clock: WaterClock,
	land: Texture,
	water: Texture,
	x: number,
	y: number,
	size: number,
	metresPerUnit: number
): Mesh<Geometry, Shader> {
	// Wave coordinates: the tile's corner reduced modulo PERIOD in double precision, plus its extent.
	const wx = (x * metresPerUnit) % PERIOD;
	const wy = (y * metresPerUnit) % PERIOD;
	const w = size * metresPerUnit;
	const geometry = new Geometry({
		attributes: {
			aPosition: [x, y, x + size, y, x + size, y + size, x, y + size],
			aUV: [0, 0, 1, 0, 1, 1, 0, 1],
			aWave: [wx, wy, wx + w, wy, wx + w, wy + w, wx, wy + w]
		},
		indexBuffer: [0, 1, 2, 0, 2, 3]
	});
	const shader = Shader.from({
		gl: tileProgram.gl,
		resources: { uLand: land.source, uWater: water.source, water: clock.uniforms }
	});
	return new Mesh({ geometry, shader });
}

/** Rivers as two animated meshes on one geometry (see riverGeometry): the wet banks, then the water over them. */
export function riverMeshes(clock: WaterClock, geometry: Geometry): Mesh<Geometry, Shader>[] {
	return riverPrograms.map(
		(program) =>
			new Mesh({
				geometry,
				shader: Shader.from({ gl: program, resources: { water: clock.uniforms } })
			})
	);
}

/** River strips as flat vertex arrays (two vertices per course point, RIVER_MARGIN half-widths to its left then right). */
export interface RiverStrips {
	position: number[];
	flow: number[];
	tangent: number[];
	edge: number[];
	index: number[];
}

/**
 * Builds strips along river courses ([x, y, strength] points in map units). Rivers are min(300, 15 × strength) m wide,
 * drawn at least `minHalfWidth` map units to each side so they never vanish when zoomed out.
 */
export function riverStrips(
	rivers: { points: number[] }[],
	metresPerUnit: number,
	minHalfWidth: number
): RiverStrips {
	const out: RiverStrips = { position: [], flow: [], tangent: [], edge: [], index: [] };
	for (const river of rivers) {
		const p = subdivide(river.points, 4);
		const n = p.length / 3;
		let along = 0;
		const lengths = [0];
		for (let k = 1; k < n; k++)
			lengths.push(
				(along += Math.hypot(p[k * 3] - p[k * 3 - 3], p[k * 3 + 1] - p[k * 3 - 2]) * metresPerUnit)
			);
		const first = out.position.length / 2;
		for (let k = 0; k < n; k++) {
			const [a, b] = [Math.max(0, k - 1), Math.min(n - 1, k + 1)];
			const dx = p[b * 3] - p[a * 3];
			const dy = p[b * 3 + 1] - p[a * 3 + 1];
			const length = Math.hypot(dx, dy) || 1;
			const [tx, ty] = [dx / length, dy / length];
			const width = Math.min(300, 15 * p[k * 3 + 2]);
			const half = Math.max(width / 2 / metresPerUnit, minHalfWidth);
			for (const side of [RIVER_MARGIN, -RIVER_MARGIN]) {
				out.position.push(p[k * 3] - ty * half * side, p[k * 3 + 1] + tx * half * side);
				out.flow.push(lengths[k], side, width);
				out.tangent.push(tx, ty);
				out.edge.push(2 * half * metresPerUnit, along - lengths[k]);
			}
			if (k > 0) {
				const v = first + 2 * k;
				out.index.push(v - 2, v - 1, v, v - 1, v + 1, v);
			}
		}
	}
	return out;
}

/** GPU geometry for riverStrips. */
export function riverGeometry(strips: RiverStrips): Geometry {
	return new Geometry({
		attributes: {
			aPosition: { buffer: new Float32Array(strips.position), format: 'float32x2' },
			aFlow: { buffer: new Float32Array(strips.flow), format: 'float32x3' },
			aTangent: { buffer: new Float32Array(strips.tangent), format: 'float32x2' },
			aEdge: { buffer: new Float32Array(strips.edge), format: 'float32x2' }
		},
		indexBuffer: new Uint32Array(strips.index)
	});
}

/**
 * Catmull-Rom through every [x, y, strength] point, `steps` points per segment: the course's corners vanish close up
 * while it stays within metres of the engine's course, well inside the valley carved along it.
 */
export function subdivide(path: number[], steps: number): number[] {
	const n = path.length / 3;
	const at = (i: number, k: number) => path[Math.max(0, Math.min(n - 1, i)) * 3 + k];
	const out: number[] = [];
	for (let i = 0; i < n - 1; i++) {
		for (let step = 0; step < steps; step++) {
			const t = step / steps;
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
