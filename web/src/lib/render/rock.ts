import { LinearMipmapLinearFilter, RepeatWrapping, WebGLRenderTarget } from 'three';
import { picture, type Easel } from './easel.ts';
import { cellLibrary } from './cellular.ts';
import { library } from './water.ts';

/** Side of the texture of rock, pixels. */
const ROCK_SIDE = 1024;

/**
 * The country's stone, by a value that wanders from region to region (about -0.5 to 0.5): dark basalt, grey limestone, tan
 * sandstone; red in the desert.
 */
export const stoneLibrary = /* glsl */ `
vec3 countryStone(float region, float arid) {
	vec3 c = mix(vec3(0.541, 0.522, 0.502), vec3(0.592, 0.541, 0.475), smoothstep(0.02, 0.22, region));
	return mix(mix(c, vec3(0.412, 0.4, 0.4), 1.0 - smoothstep(-0.28, -0.08, region)), vec3(0.663, 0.412, 0.29), 0.85 * arid);
}
`;

/** Reads the texture of rock. */
export const rockLibrary = /* glsl */ `
uniform sampler2D uRock;
// How rock's face tilts at p on it (metres; xy, along p's axes) and how light it is (z, dark in cracks), from rockFragment's
// blocks: a few to a few dozen pixels large, at any distance. Of two copies, one four times the size of the other, each
// changes its size by sixteen where only the other shows, so the graphics card can choose how sharp to read them.
vec3 facets(vec2 p, float pixel) {
	float level = 0.25 * log2(300.0 * pixel), t = smoothstep(0.42, 0.58, 2.0 * abs(level - floor(level + 0.5)));
	vec3 face = vec3(-0.5);
	if (t < 1.0) face += (1.0 - t) * texture(uRock, p / exp2(4.0 * floor(level + 0.5))).rgb;
	if (t > 0.0) face += t * texture(uRock, p / exp2(4.0 * floor(level) + 2.0) + 0.37).rgb;
	return face / sqrt(1.0 - 2.0 * t * (1.0 - t));
}
`;

/** Blocks of rock within blocks, each a face tilted its own way, with cracks between: a normal map that repeats. */
const rockFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
out vec4 outColour;
float wrap;
${library}
${cellLibrary('mod(i + o, wrap)')}
void main() {
	vec2 tilt = vec2(0.0);
	float tone = 0.0;
	for (int k = 0; k < 6; k++) {
		wrap = floor(6.0 * pow(2.2, float(k)));
		float bends = floor(0.7 * wrap);
		vec2 bend = vec2(pnoise(vUV * bends, bends), pnoise(vUV * bends + 0.5, bends));
		vec4 q = cells(vUV * wrap + 0.3 * bend);
		float turn = 40.0 * q.w;
		float weight = 1.4 * pow(0.8, float(k)); // broad faces tell more than the grit on them
		tilt += weight * (0.55 * vec2(cos(turn), sin(turn)) - 0.8 * q.yz * (0.5 + 0.5 * fract(q.w * 5.3)));
		tone += 0.7 * q.w + 0.6 * smoothstep(0.0, 0.14, q.x) - 0.48; // which leaves the average alone
	}
	outColour = vec4(0.5 + 0.2 * vec3(tilt, tone), 1.0);
}
`;

/** The texture of rock, drawn once. */
export function rockTexture(easel: Easel): WebGLRenderTarget {
	const target = new WebGLRenderTarget(ROCK_SIDE, ROCK_SIDE, {
		depthBuffer: false,
		generateMipmaps: true,
		minFilter: LinearMipmapLinearFilter,
		wrapS: RepeatWrapping,
		wrapT: RepeatWrapping
	});
	const material = picture(rockFragment);
	easel.paint(material, target);
	material.dispose();
	return target;
}
