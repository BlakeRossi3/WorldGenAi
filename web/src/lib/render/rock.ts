import { LinearMipmapLinearFilter, RedFormat, RepeatWrapping, WebGLRenderTarget } from 'three';
import { picture, type Easel } from './easel.ts';
import { library } from './water.ts';

/** GLSL for cells: `at` names the lattice point that seeds a cell. */
export const cellLibrary = (at = 'i + o') => /* glsl */ `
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

/** Side of the texture of rock, pixels. */
const ROCK_SIDE = 1024;

/** Reads the texture of rock. */
export const rockLibrary = /* glsl */ `
uniform sampler2D uRock;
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
`;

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

/** The texture of rock, drawn once. */
export function rockTexture(easel: Easel): WebGLRenderTarget {
	const target = new WebGLRenderTarget(ROCK_SIDE, ROCK_SIDE, {
		format: RedFormat,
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
