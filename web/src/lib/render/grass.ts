import {
	CustomBlending,
	Float32BufferAttribute,
	InstancedBufferAttribute,
	InstancedBufferGeometry,
	OneFactor,
	ZeroFactor,
	type RawShaderMaterial
} from 'three';
import { material } from './easel.ts';
import { heightLibrary, lightLibrary, placeLibrary, throughAir, yardLibrary } from './space.ts';

/** Metres between the furrows of a field; a whole number of them in PERIOD (water.ts). */
export const ROW = '1.0';

/** Tufts on a patch near by: the first two fifths stand all over it, each other fifth around the eye, the closer the denser. */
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
in vec3 aSpot;   // where on the patch, or in the smaller squares it repeats in, 0 to 1, and a number of its own
uniform sampler2D uElev, uPaint, uSward, uWet;
uniform vec4 uPatch;
uniform vec3 uRect;
uniform vec2 uWave;
uniform float uFade, uThin, uTime;
out vec2 vCorner;
flat out vec3 vDark;   // black as the air shows it, and how far from it the ground's colour is
flat out vec3 vColour;
flat out vec2 vCard; // which photograph (boughs.cjs), and 1, or -1 if seen from behind
flat out float vDome;  // how much lower it is at its sides
flat out float vThere; // 0 to 1 as it comes into sight
flat out float vFar; // 1 where its blades are too small to tell apart
${heightLibrary}
${placeLibrary}
${lightLibrary}
${throughAir}
${yardLibrary}
void main() {
	gl_Position = vec4(0.0);
	vec2 spot = aSpot.xy + 0.004 * sin(aSpot.z * vec2(911.0, 1733.0));
	// Most are only where the eye is: each stands at the same place in every small square of the land, and is drawn in the one nearest by.
	float level = float(max(gl_InstanceID / ${TUFTS / 5} - 1, 0)), period = uPatch.z / exp2(level);
	vec2 eye = (vec2(cameraPosition.x, -cameraPosition.y) - uPatch.xy) / period - 0.3 * vec2(viewMatrix[0][2], -viewMatrix[1][2]);
	if (level > 0.0) spot += floor(eye - spot + 0.5);
	float off = distance(spot, eye);
	spot /= exp2(level);
	if (spot != clamp(spot, 0.0, 1.0) || (level > 0.0 && off > 0.5)) return;
	vec2 uv = uRect.xy + spot * uRect.z;
	vec4 sward = textureLod(uSward, uv, 0.0);
	// Where it stays short it stands in tussocks, the fewer the drier, with turf too low to see between them.
	float own = aSpot.z, tussock = sward.a > 0.5 ? 0.0 : smoothstep(0.28, 0.12, sward.b);
	if (sward.b < 0.03 || fract(own * 53.7) > 1.0 - tussock * (0.7 - 2.5 * sward.b)) return;
	sward.b = mix(sward.b, 0.24 - 0.1 * sward.b, tussock);
	float tall = 1.6 * sward.b * (0.65 + 0.5 * own) * uFade;
	vec2 wet = textureLod(uWet, uv, 0.0).rg;
	if (tall < 0.06 || wet.r + wet.g > 0.3) return;
	vec2 at = uPatch.xy + spot * uPatch.z;
	if (yard(at) > 0.5) (sward.a = 0.0, sward.b = min(sward.b, 0.15), tall = min(tall, 0.3));
	if (sward.a > 0.5) {
		// Corn stands in its rows.
		vec2 across = normalize(2.0 * sward.rg - 1.0 + 1e-4);
		float x = dot(uWave + uv * 256.0 * uPatch.w, across) / ${ROW} - 0.25;
		at += across * (floor(x + 0.5) - x) * ${ROW};
	}
	float ground = heightAt(uElev, uv);
	place(at, ground);
	// Few stand far off: in a meadow they pass for tussocks, but corn has none, and ends.
	if (level > 0.0 || sward.a > 0.5) tall *= smoothstep(0.5, 0.34, length(vec2(off * period, 0.8 * (cameraPosition.z - ground * uLift))) / (level > 0.0 ? period : 110.0));
	// It fades out as it gets too small, and seen from above, where there is nothing of it to see.
	tall *= smoothstep(${GRASS}, 0.6 * ${GRASS}, vMpp) * smoothstep(0.97, 0.85, vView.z);
	// A few pixels high, it would be no more than a dash, all the more where few stand.
	vThere = smoothstep(1.0, 1.8, tall / ((1.0 + 0.6 * fract(own * 7.1)) * (level > 1.0 ? 8.0 : 15.0) * vMpp));
	if (vThere == 0.0) return;
	vec4 paint = textureLod(uPaint, uv, 0.0);
	float wide = (sward.a > 0.5 ? 0.2 + 0.6 * tall : (0.1 - 0.1 * tussock + 0.8 * tall)) * (0.8 + 0.5 * fract(own * 7.1)) / sqrt(max(uThin, 0.1));
	vec2 right = normalize(vec2(viewMatrix[0][0], -viewMatrix[1][0]));
	float gust = sin(1.6 * uTime + 0.11 * at.x + 0.05 * at.y) + 0.5 * sin(3.7 * uTime + 0.5 * at.x - 0.3 * at.y + 6.0 * own);
	at += right * aCorner.x * wide + aCorner.y * aCorner.y * tall * (0.1 + 0.07 * gust) * vec2(0.92, 0.39);
	gl_Position = place(at, ground + (aCorner.y * tall - 0.05) / uLift);
	vCorner = aCorner;
	vDome = mix(0.1, 0.35, tussock);
	float kind = fract(own * 29.3);
	vCard.x = sward.a > 0.5 ? (sward.b > 0.3 ? 4.0 + step(0.5, fract(7.0 * sward.r + 3.0 * sward.g)) : 2.0) : sward.b < 0.16 ? 2.0 : kind < 0.2 ? 1.0 : kind < 0.7 ? 0.0 : 3.0;
	vCard.y = fract(own * 17.9) < 0.5 ? -1.0 : 1.0;
	vFar = smoothstep(0.004, 0.03, vMpp);
	vDark = air(vec3(0.0), uMpp);
	vColour = air((0.84 + 0.2 * tussock) * beyond(paint.rgb) * (0.92 + 0.2 * fract(own * 13.7)), uMpp) - vDark;
}
`;

const fragment = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
in vec2 vCorner;
flat in vec3 vDark;
flat in vec3 vColour;
flat in vec2 vCard;
flat in float vDome;
flat in float vThere;
flat in float vFar;
uniform sampler2DArray uGrass;
out vec4 outColour;
void main() {
	// A photograph of grass, seen from either side. From afar gaps and blades blur into each other, and no tuft stands out from the next.
	float up = vCorner.y + vDome * vCorner.x * vCorner.x;
	vec4 card = texture(uGrass, vec3(0.5 + 0.5 * vCorner.x * vCard.y, up, vCard.x));
	float alpha = step(0.0, up) * mix(clamp((card.a - 0.45) / max(fwidth(card.a), 0.08) + 0.5, 0.0, 1.0), card.a, vFar) * vThere;
	if (alpha < 0.1) discard;
	// It is as light and dark as the photograph, and in part of its colours, but on the whole as the ground is.
	vec3 share = 2.0 * card.rgb;
	outColour = vec4(vDark + vColour * mix(vec3(mix(dot(share, vec3(0.3, 0.6, 0.1)), 1.1, 0.5 * vFar)), share, 0.6 - 0.3 * vFar), alpha);
}
`;

/** The tufts of a patch, spread evenly however few of the first ones are drawn. */
export function tufts(): InstancedBufferGeometry {
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('aCorner', new Float32BufferAttribute([-1, 0, 1, 0, 1, 1, -1, 1], 2));
	geometry.setIndex([0, 1, 2, 0, 2, 3]);
	const spots = new Float32Array(3 * TUFTS);
	for (let k = 0; k < TUFTS; k++) {
		// Steps of the plastic number's powers, which never fall into rows (Roberts' R2).
		const fifth = Math.floor((5 * k) / TUFTS);
		const nth = fifth < 2 ? k : (k % (TUFTS / 5)) + 0.3 * fifth;
		spots.set([(0.7548776662 * nth) % 1, (0.569840291 * nth) % 1, (0.6180339887 * k) % 1], 3 * k);
	}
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
