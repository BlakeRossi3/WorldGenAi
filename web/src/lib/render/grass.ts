import {
	CustomBlending,
	Float32BufferAttribute,
	InstancedBufferAttribute,
	InstancedBufferGeometry,
	LinearMipmapLinearFilter,
	OneFactor,
	RepeatWrapping,
	WebGLRenderTarget,
	ZeroFactor,
	type RawShaderMaterial
} from 'three';
import { cellLibrary } from './cellular.ts';
import { material, picture, type Easel } from './easel.ts';
import { airLibrary, heightLibrary, lightLibrary, placeLibrary, yardLibrary } from './space.ts';

import { library } from './water.ts';

/** Metres between the furrows of a field; a whole number of them in PERIOD (water.ts). */
export const ROW = '1.0';

/** Tufts on a tile near by. */
export const TUFTS = 48000;
/** Metres a device pixel covers from which grass is too small to see. */
export const GRASS = 0.4;

/*
 * Grass, corn and hedges that stand up from the ground (RENDER-039): tufts of a dozen blades that face the eye, as tall and
 * as dense as the ground's picture says (ground.ts) and of its colour, so that they grow out of it without a seam.
 */

const vertex = /* glsl */ `
precision highp float;
precision highp int;
in vec2 aCorner; // -1 to 1 across, 0 to 1 up
in vec3 aSpot;   // where on the patch, 0 to 1, and a number of its own
uniform sampler2D uElev, uPaint, uMatter, uSward, uWet;
uniform vec4 uPatch;
uniform vec3 uRect;
uniform vec2 uWave;
uniform float uFade, uThin, uTime;
out vec2 vCorner;
flat out vec3 vColour;
flat out vec3 vOwn; // a number of its own; how much of an ear it bears; how high it is, m
flat out float vKept;
${heightLibrary}
${placeLibrary}
${lightLibrary}
${yardLibrary}
void main() {
	gl_Position = vec4(0.0);
	vec2 spot = aSpot.xy + 0.004 * sin(aSpot.z * vec2(911.0, 1733.0)), uv = uRect.xy + spot * uRect.z;
	vec4 sward = textureLod(uSward, uv, 0.0);
	float own = aSpot.z, tall = 1.6 * sward.b * (0.65 + 0.5 * own) * uFade;
	vec2 wet = textureLod(uWet, uv, 0.0).rg;
	if (tall < 0.06 || wet.r + wet.g > 0.3) return;
	vec2 at = uPatch.xy + spot * uPatch.z;
	if (yard(at) > 0.5) (sward.a = 0.0, sward.b = min(sward.b, 0.15), tall = min(tall, 0.2));
	if (sward.a > 0.5) {
		// Corn stands in its rows.
		vec2 across = normalize(2.0 * sward.rg - 1.0 + 1e-4);
		float x = dot(uWave + uv * 256.0 * uPatch.w, across) / ${ROW} - 0.25;
		at += across * (floor(x + 0.5) - x) * ${ROW};
	}
	float ground = heightAt(uElev, uv);
	place(at, ground);
	// It fades out as it gets too small, and seen from above, where there is nothing of it to see.
	tall *= smoothstep(${GRASS}, 0.6 * ${GRASS}, vMpp) * smoothstep(0.97, 0.85, vView.z);
	if (tall < 0.8 * vMpp) return;
	vec4 paint = textureLod(uPaint, uv, 0.0), matter = textureLod(uMatter, uv, 0.0);
	float wide = (0.45 + 0.6 * tall) * (0.8 + 0.5 * fract(own * 7.1)) / sqrt(max(uThin, 0.1));
	vec2 right = normalize(vec2(viewMatrix[0][0], -viewMatrix[1][0]));
	float gust = sin(1.6 * uTime + 0.11 * at.x + 0.05 * at.y) + 0.5 * sin(3.7 * uTime + 0.5 * at.x - 0.3 * at.y + 6.0 * own);
	at += right * aCorner.x * wide + aCorner.y * aCorner.y * tall * (0.1 + 0.07 * gust) * vec2(0.92, 0.39);
	gl_Position = place(at, ground + (aCorner.y * tall - 0.05) / uLift);
	vCorner = aCorner;
	vOwn = vec3(own, step(0.5, sward.a) * smoothstep(0.5, 0.8, 1.6 * sward.b), tall);
	vColour = beyond(paint.rgb) * (0.92 + 0.2 * fract(own * 13.7));
	vKept = mix(1.0, 0.4, matter.b);
}
`;

const fragment = /* glsl */ `
precision highp float;
in vec2 vCorner;
flat in vec3 vColour;
flat in vec3 vOwn;
flat in float vKept;
uniform float uMpp;
out vec4 outColour;
${lightLibrary}
${airLibrary}
void main() {
	// Ten blades, each leaning its own way and of its own height.
	float x = 5.0 * (vCorner.x + 1.0) + 0.9 * vCorner.y * vCorner.y * sin(20.0 * vOwn.x + 2.0 * floor(5.0 * vCorner.x)), blade = floor(x), own = fract(sin(blade * 12.99 + vOwn.x * 78.2) * 4375.5);
	float up = vCorner.y / (0.55 + 0.45 * own), ear = vOwn.y * step(0.72, up);
	float half_ = mix(0.36 * (1.0 - 0.8 * up), 0.3, ear), pixel = max(fwidth(x), 0.02);
	float alpha = smoothstep(half_ + pixel, half_ - pixel, abs(fract(x) - 0.5)) * step(up, 1.0);
	if (alpha < 0.1) discard;
	// Dark at the foot, where little light comes; the tips let it through.
	vec3 c = vColour * mix(0.55, 1.12, up) * mix(vec3(1.0), vec3(1.04, 1.03, 0.94), up) * (0.9 + 0.2 * own);
	c = mix(c, c * vec3(1.08, 1.05, 0.97), ear);
	outColour = vec4(air(shown(c), uMpp), alpha);
}
`;

/** Metres the texture of turf spans. */
export const TURF = 4;

/** Turf from above, which repeats: blades every which way over tussocks. Its slope across and down, its height, and how dry it is. */
const turfFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
out vec4 outColour;
float wrap;
${library}
${cellLibrary('mod(i + o, wrap)')}
float dry;
float height(vec2 uv) {
	wrap = 8.0;
	vec4 q = cells(uv * wrap + 0.25 * vec2(pnoise(uv * 16.0, 16.0), pnoise(uv * 16.0 + 0.5, 16.0)));
	float tussock = max(1.0 - 1.9 * dot(q.yz, q.yz), 0.0) * (0.6 + 0.4 * q.w), blades = 0.0;
	dry = 0.5 + 0.3 * q.w;
	for (int k = 0; k < 3; k++) {
		float n = k == 0 ? 22.0 : k == 1 ? 34.0 : 53.0;
		vec2 p = uv * n, i = floor(p);
		for (int j = 0; j < 9; j++) {
			vec2 o = vec2(j % 3 - 1, j / 3 - 1), h = hash22(mod(i + o, n) + float(k) * 7.0), d = p - i - o - 0.5 - 0.4 * h;
			vec2 way = vec2(cos(9.0 * h.x), sin(9.0 * h.x));
			float along = dot(d, way), across = dot(d, vec2(-way.y, way.x)) + 0.25 * along * along;
			float blade = max(1.0 - along * along, 0.0) * smoothstep(0.17, 0.03, abs(across)) * (0.65 + 0.35 * h.y);
			if (blade > blades) (blades = blade, dry += 0.12 * h.y);
		}
	}
	return 0.5 * tussock + 0.5 * blades;
}
void main() {
	const float E = 1.0 / 1024.0;
	float h = height(vUV), d = dry;
	outColour = vec4(0.5 + 7.0 * (vec2(height(vUV + vec2(E, 0.0)), height(vUV + vec2(0.0, E))) - h), h, d);
}
`;

/** The texture of turf, drawn once. */
export function turfTexture(easel: Easel): WebGLRenderTarget {
	const target = new WebGLRenderTarget(1024, 1024, {
		depthBuffer: false,
		generateMipmaps: true,
		minFilter: LinearMipmapLinearFilter,
		anisotropy: 4,
		wrapS: RepeatWrapping,
		wrapT: RepeatWrapping
	});
	const material = picture(turfFragment);
	easel.paint(material, target);
	material.dispose();
	return target;
}

/** The tufts of a patch, spread evenly over it however few of the first ones are drawn. */
export function tufts(): InstancedBufferGeometry {
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('aCorner', new Float32BufferAttribute([-1, 0, 1, 0, 1, 1, -1, 1], 2));
	geometry.setIndex([0, 1, 2, 0, 2, 3]);
	const spots = new Float32Array(3 * TUFTS);
	for (let k = 0; k < TUFTS; k++)
		// Steps of the plastic number's powers, which never fall into rows (Roberts' R2).
		spots.set([(0.7548776662 * k) % 1, (0.569840291 * k) % 1, (0.6180339887 * k) % 1], 3 * k);
	geometry.setAttribute('aSpot', new InstancedBufferAttribute(spots, 3));
	return geometry;
}

/** The grass of a patch whose uniforms (terrain.ts) these are. */
export const grassMaterial = (uniforms: RawShaderMaterial['uniforms']) =>
	material(vertex, fragment, uniforms, {
		side: 2,
		alphaToCoverage: true,
		// As trees do (trees.ts).
		blending: CustomBlending,
		blendSrc: OneFactor,
		blendDst: ZeroFactor,
		blendSrcAlpha: ZeroFactor,
		blendDstAlpha: OneFactor
	});
