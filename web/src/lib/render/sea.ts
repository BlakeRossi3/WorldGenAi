import {
	HalfFloatType,
	LinearMipmapLinearFilter,
	RepeatWrapping,
	Vector4,
	WebGLRenderTarget,
	type RawShaderMaterial,
	type Texture
} from 'three';
import { picture, type Easel } from './easel.ts';
import { mistLibrary } from './mist.ts';
import { iceLibrary } from './seasons.ts';
import { airLibrary, type Shared } from './space.ts';
import { library } from './water.ts';

/*
 * The sea and lakes, over the land (and the rivers running into them). Their waves are summed once a frame into two small
 * textures that repeat, as games do (D-048), so there can be a great many: swell for the sea, and chop. The textures' coarser
 * copies average the waves too small to see, and tell how rough they leave the water.
 */

/** One wave of a texture: whole cycles across it, east and south; cycles a second; slope. */
type Wave = [a: number, b: number, hertz: number, slope: number];

/** A texture of waves: its side and the longest and shortest wave, metres; how far off the wind they run, longest and shortest. */
interface Band {
	side: number;
	waves: [longest: number, shortest: number];
	spread: [longest: number, shortest: number];
	/** Which way the wind blows there, radians from east to south; the chop's texture is laid down turned. */
	wind: number;
	/** Variance of the slope of all its waves together. */
	variance: number;
}

const WIND = Math.atan2(0.39, 0.92);
export const SWELL: Band = {
	side: 1024,
	waves: [300, 11],
	spread: [0.3, 0.75],
	wind: WIND,
	variance: 0.009
};
export const CHOP: Band = {
	side: 512 / 5,
	waves: [12, 1.5],
	spread: [0.5, 0.9],
	wind: WIND - Math.atan2(3, 4),
	variance: 0.012
};
/** Waves in a texture, and its pixels across. */
const [COUNT, PIXELS] = [32, 256];

/**
 * The waves of a band: from longest to shortest, each fitted to its texture, with deep water's speed, ω = √(g k), and the
 * weaker the further off the wind it runs.
 */
export function waves({ side, waves: [longest, shortest], spread, wind, variance }: Band): Wave[] {
	const all = Array.from({ length: COUNT }, (_, k): Wave => {
		const t = k / (COUNT - 1);
		// Spread evenly to either side of the wind, never two alike in a row.
		const off = (2 * ((k * 0.618034) % 1) - 1) * (spread[0] + (spread[1] - spread[0]) * t);
		const cycles = side / (longest * (shortest / longest) ** t);
		const [a, b] = [Math.cos(wind + off), Math.sin(wind + off)].map((c) => Math.round(cycles * c));
		return [a, b, Math.sqrt((9.81 * Math.hypot(a, b)) / (2 * Math.PI * side)), Math.cos(off) ** 4];
	});
	const scale = Math.sqrt((2 * variance) / all.reduce((sum, w) => sum + w[3] ** 2, 0));
	return all.map(([a, b, hertz, slope]) => [a, b, hertz, slope * scale]);
}

/** Slope east and south, its square, and how the surface heaps up (the crests' sharpness), at a place in the texture. */
const waveFragment = /* glsl */ `
precision highp float;
in vec2 vUV;
out vec4 outWave;
uniform vec4 uWaves[${COUNT}];
uniform float uTime;
void main() {
	vec2 slope = vec2(0.0);
	float crest = 0.0;
	for (int k = 0; k < ${COUNT}; k++) {
		vec4 w = uWaves[k];
		float at = 6.28318530718 * fract(dot(w.xy, vUV) - w.z * uTime + 0.754878 * float(k));
		slope -= w.w * sin(at) * normalize(w.xy);
		crest += w.w * cos(at);
	}
	outWave = vec4(slope, dot(slope, slope), crest);
}
`;

/** The two textures of waves, drawn anew every frame that shows water. */
export class Waves {
	private readonly bands: { target: WebGLRenderTarget; material: RawShaderMaterial }[];

	constructor(
		private readonly easel: Easel,
		shared: Shared
	) {
		this.bands = [SWELL, CHOP].map((band) => ({
			target: new WebGLRenderTarget(PIXELS, PIXELS, {
				type: HalfFloatType,
				depthBuffer: false,
				generateMipmaps: true,
				minFilter: LinearMipmapLinearFilter,
				wrapS: RepeatWrapping,
				wrapT: RepeatWrapping,
				anisotropy: 2
			}),
			material: picture(waveFragment, {
				uTime: shared.uTime,
				uWaves: { value: waves(band).map((w) => new Vector4(...w)) }
			})
		}));
		[shared.uSwell.value, shared.uChop.value] = this.bands.map((b): Texture => b.target.texture);
	}

	draw(): void {
		for (const { material, target } of this.bands) this.easel.paint(material, target);
	}

	destroy(): void {
		for (const { material, target } of this.bands) {
			material.dispose();
			target.dispose();
		}
	}
}

export const seaFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
in vec2 vRise;
out vec4 outColour;
uniform sampler2D uWet;
uniform sampler2D uPaint; // the water as it looks when flat; how much surf reaches it
uniform vec2 uWave;
uniform vec4 uPatch;
uniform float uMpp;
${library}
${airLibrary}
${mistLibrary}
${iceLibrary}
uniform sampler2D uSwell;
uniform sampler2D uChop;

// Surface slope at m (metres), the slope variance of the waves too small to draw, and how far they heap up into crests.
// Waves come in groups: their strength swells and fades in patches that travel with them. Each texture is read twice,
// turned and at another size, so that its repeating doesn't show.
vec2 waveSlope(vec2 m, float depth, float lake, float gust, out float hidden, out float crest) {
	crest = 0.0;
	hidden = (1.0 - lake) * ${SWELL.variance} + 0.5 * ${CHOP.variance};
	float seen = smoothstep(104.0, 50.0, mpp); // from there on even the longest swell is under 3 pixels
	if (seen == 0.0) return vec2(0.0);
	vec2 bent = m + 40.0 * vec2(noiseAt(m, 512.0), noiseAt(m + 77.0, 512.0));
	float swell = (1.0 - lake) * (0.4 + 0.6 * smoothstep(0.0, 20.0, depth)) * (0.5 + 0.6 * gust);
	float chop = mix(0.8, 1.1, lake) * gust;
	const mat2 TURN = mat2(12.0, -5.0, 5.0, 12.0) / 13.0, CHOP_TURN = mat2(4.0, -3.0, 3.0, 4.0) / 5.0;
	vec4 a = texture(uSwell, bent / ${SWELL.side}.0);
	vec4 b = texture(uSwell, TURN * bent * 13.0 / 8192.0);
	vec4 c = texture(uChop, CHOP_TURN * bent * 5.0 / 512.0);
	vec4 d = texture(uChop, CHOP_TURN * TURN * bent * 65.0 / 4096.0);
	hidden = mix(hidden, 0.5 * (swell * swell * (a.b + b.b - dot(a.rg, a.rg) - dot(b.rg, b.rg)) + chop * chop * (c.b + d.b - dot(c.rg, c.rg) - dot(d.rg, d.rg))), seen);
	crest = 0.7 * (swell * (a.a + b.a) + chop * (c.a + d.a));
	return 0.7 * seen * (swell * (a.rg + b.rg * TURN) + chop * (c.rg + d.rg * TURN) * CHOP_TURN);
}

void main() {
	mpp = vMpp;
	view = normalize(vView);
	vec4 wet = texture(uWet, vUV);
	float water = smoothstep(0.3, 0.7, wet.r + wet.g);
	if (water < 0.004 || walled(wet, vRise)) discard;
	float lake = wet.g / max(wet.r + wet.g, 0.001);
	float depth = wet.b * wet.b * 1250.0;
	vec2 m = uWave + vUV * 256.0 * uPatch.w;

	// Wind: drifting slicks on the sea, gusts (cat's paws) sweeping across lakes.
	float slick = (1.0 - lake) * (2.0 * weather(m + WIND * uDrift).b - 1.0);
	float gust = mix(0.8, 0.3 + 1.1 * clamp(2.0 * weather(m - WIND * uTime * 6.0).a - 0.5, 0.0, 1.0), lake > 0.5 ? smoothstep(12.0, 4.0, mpp) : smoothstep(104.0, 50.0, mpp));
	float hidden, crest;
	vec2 slope = waveSlope(m, depth, lake, gust, hidden, crest);
	// Seen along the water, crests hide the troughs behind them: less of each wave's slope shows, or the far sea is all stripes.
	float along = smoothstep(0.55, 0.1, view.z) * smoothstep(0.5, 3.0, mpp);
	vec3 n = normalize(vec3(-slope * (1.0 - 0.65 * along), 1.0));
	float roughness = 0.0012 + hidden * (1.0 + 0.5 * slick);

	vec4 paint = texture(uPaint, vUV);
	vec3 body = paint.rgb;
	if (depth < 9.0) body *= 1.0 + 0.45 * caustics(m) * smoothstep(0.1, 1.2, depth) * exp(-depth / 3.0) * (1.0 - 0.6 * lake);
	vec3 colour = shadeWater(body, n, roughness) * (1.0 + 0.05 * slick);
	// Water roughened by waves too small to draw reflects more sky: gusts read as drifting lighter patches.
	colour = mix(colour, SKY, clamp(hidden * 6.0, 0.0, 0.14));
	// From higher up a lake shows where the wind combs it: long streaks, some bright with ripples and some smooth, drifting along.
	float combed = lake * smoothstep(1.5, 6.0, mpp);
	if (combed > 0.0) {
		vec2 along = m - WIND * uTime * 5.0;
		along = vec2(2.0 * along.x + along.y, 6.0 * (2.0 * along.y - along.x)); // in whole numbers, so that it still repeats
		colour = mix(colour, SKY, 0.22 * combed * smoothstep(-0.25, 0.8, 0.6 * noiseAt(along, 8192.0) * resolved(600.0) + 0.45 * noiseAt(along + 9000.0, 2048.0) * resolved(150.0) + 0.3 * noiseAt(along, 512.0) * resolved(40.0)));
	}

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
		// From high up only some stretches of coast show their surf, and then none does: not an even rim.
		float exposed = smoothstep(-0.1, 0.3, noiseAt(m, 8192.0) + 0.5 * noiseAt(m, 1024.0));
		foam *= mix(1.0, 0.8 * exposed * smoothstep(400.0, 100.0, mpp), smoothstep(12.0, 50.0, mpp));
	}
	// Whitecaps where crests heap up enough to break (open sea only).
	foam += 1.4 * smoothstep(0.27, 0.36, crest) * (1.0 - lake);
	foam *= paint.a;
	if (foam > 0.0) colour = mix(colour, FOAM, 0.9 * clamp(foam * foamTexture(m), 0.0, 1.0));
	if (lake > 0.5) {
		float ice = frozen(vUV.y, vHigh, wet.a * 4080.0);
		ice = smoothstep(0.0, 0.03, ice - 0.012 * depth - 0.2 * noiseAt(m, 256.0) - 0.08 * noiseAt(m, 32.0) - 0.04 * noiseAt(m, 8.0) - 0.08);
		if (ice > 0.0) colour = mix(colour, iceAt(m), ice);
		// Mist lies on tarns and along the shore; out on deep water the wind clears it.
		colour = misty(colour, vUV, m, 1.0 - 0.9 * smoothstep(2.0, 25.0, depth), wet.a);
	}
	outColour = vec4(air(shown(colour * clouds(m)), uMpp), 1.0) * water;
}
`;
