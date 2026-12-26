import type { IUniform, Texture } from 'three';
import { BORDER } from '#lib/data/tiles.ts';

/* Puts things on the ground in the view (D-033): GLSL shared by land, water and trees. */

/** Uniforms every material shares: the camera's scale, exaggeration and haze, the water's clock, and the textures of rock, foliage and waves. */
export type Shared = Record<
	'uTime' | 'uDrift' | 'uMpp' | 'uFlow' | 'uDist' | 'uLift' | 'uSharp',
	IUniform<number>
> &
	Record<'uRock' | 'uFoliage' | 'uSwell' | 'uChop', IUniform<Texture | null>>;

/**
 * Places ground for drawing: `place(p, metres)` puts a point `p` metres east and south of the point looked at on screen,
 * leaving in vMpp the metres a device pixel covers there, in vView the way to the eye, in vAway how far off it is and in
 * vHigh its height.
 */
export const placeLibrary = /* glsl */ `
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform float uLift; // vertical exaggeration
uniform float uDist; // metres from the eye to the point looked at
uniform float uMpp;  // metres per device pixel there
out float vMpp;
out float vAway;
out float vHigh;
out vec3 vView;
vec4 place(vec2 p, float metres) {
	vec3 at = vec3(p.x, -p.y, metres * uLift);
	vec4 seen = viewMatrix * vec4(at, 1.0);
	vec3 view = normalize(cameraPosition - at);
	vView = vec3(view.x, -view.y, view.z);
	vAway = -seen.z / uDist;
	vHigh = metres;
	vMpp = uMpp * vAway / sqrt(max(view.z, 0.15));
	return projectionMatrix * seen;
}
// The same place pulled 'metres' towards the eye in depth only, so what lies on the ground isn't lost in it.
vec4 lifted(vec4 clip, float metres) {
	float w = clip.w - min(metres, 0.5 * clip.w);
	float z = projectionMatrix[2][2] * -w + projectionMatrix[3][2];
	return vec4(clip.xy, z / w * clip.w, clip.w);
}
`;

/**
 * How far trees are drawn one by one (RENDER-017): 1 close by, 0 where a pixel of `mpp` metres is too coarse for them and
 * the ground shows its painted woods instead. The same at any sharpness (pace.ts), so woods don't change as it adapts.
 */
export const treeLibrary = /* glsl */ `
uniform float uSharp; // share of full resolution drawn at
float treesHere(float mpp) { return 1.0 - smoothstep(0.65, 1.0, mpp * uSharp); }
`;

/** Reads a tile's heights (metres above sea level, BORDER included) at `uv`, bilinearly. */
export const heightLibrary = /* glsl */ `
float heightAt(sampler2D tile, vec2 uv) {
	vec2 p = clamp(uv * 256.0 + ${BORDER - 0.5}, 0.0, ${255 + 2 * BORDER - 0.001});
	ivec2 i = ivec2(p);
	vec2 f = p - vec2(i);
	float a = texelFetch(tile, i, 0).r, b = texelFetch(tile, i + ivec2(1, 0), 0).r;
	float c = texelFetch(tile, i + ivec2(0, 1), 0).r, d = texelFetch(tile, i + ivec2(1, 1), 0).r;
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`;

/**
 * Light (RENDER-022): the sun in the north-west, 35 degrees up and a little warm; the sky, blue, on whatever sees it; and a
 * little thrown back by the ground. It adds up in linear light, as real light does, so shade is deep but never black.
 */
export const lightLibrary = /* glsl */ `
const vec3 SUN = vec3(-0.5792, -0.5792, 0.5736);
// On ground that faces the sun by 'facing' (the cosine) and has this share of the sun and of the sky; 1 on open level ground.
vec3 daylight(float facing, float sun, float sky) {
	return 1.2 * sun * max(facing, 0.0) * vec3(1.06, 1.0, 0.88) + 0.3 * sky * vec3(0.76, 0.97, 1.3) + 0.03;
}
vec3 lit(vec3 colour, vec3 light) { return pow(pow(colour, vec3(2.2)) * light, vec3(1.0 / 2.2)); }
`;

/** The air's colour along a way of looking: warmer towards the sun in the north-west. */
export const hazeLibrary = /* glsl */ `
vec3 haze(vec2 along) {
	float towards = clamp(-0.70710678 * (along.x + along.y), 0.0, 1.0);
	return mix(vec3(0.69, 0.79, 0.89), vec3(0.93, 0.87, 0.78), 0.7 * towards * towards);
}
`;

/** Reads fragment inputs left by place(), and the air between the eye and the ground. */
export const airLibrary = /* glsl */ `
in float vMpp;
in float vAway;
in float vHigh;
in vec3 vView;
uniform float uDist;
${hazeLibrary}
// Aerial perspective (RENDER-010, RENDER-018): the far view, and in a tilted one the distance, are seen through more air,
// thickest over low country, so ranges stand out of it. It takes the blue out of the ground's light and adds its own first.
vec3 air(vec3 c, float mppAhead) {
	float veil = 0.12 * smoothstep(30.0, 800.0, mppAhead);
	float thick = 0.08 + 0.12 * exp(-max(vHigh, 0.0) / 900.0);
	vec3 through = (1.0 - veil) * exp(-thick * max(0.0, vAway - 1.1) * vec3(0.8, 1.0, 1.3));
	return mix(haze(-vView.xy), c, through);
}
`;
