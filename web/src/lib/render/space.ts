import type { IUniform } from 'three';

/* Puts things on the ground in the view (D-033): GLSL shared by land, water and trees. */

/** Uniforms every material shares: the camera's scale, exaggeration and haze, and the water's clock. */
export type Shared = Record<
	'uTime' | 'uDrift' | 'uMpp' | 'uFlow' | 'uDist' | 'uLift',
	IUniform<number>
>;

/**
 * Places ground for drawing: `place(p, metres)` puts a point `p` metres east and south of the point looked at on screen,
 * leaving in vMpp the metres a device pixel covers there, in vView the way to the eye and in vAway how far off it is.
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
out vec3 vView;
vec4 place(vec2 p, float metres) {
	vec3 at = vec3(p.x, -p.y, metres * uLift);
	vec4 seen = viewMatrix * vec4(at, 1.0);
	vec3 view = normalize(cameraPosition - at);
	vView = vec3(view.x, -view.y, view.z);
	vAway = -seen.z / uDist;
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

/** Reads a tile's heights (metres above sea level, one-pixel border) at `uv`, bilinearly. */
export const heightLibrary = /* glsl */ `
float heightAt(sampler2D tile, vec2 uv) {
	vec2 p = clamp(uv * 256.0 + 0.5, 0.0, 256.999);
	ivec2 i = ivec2(p);
	vec2 f = p - vec2(i);
	float a = texelFetch(tile, i, 0).r, b = texelFetch(tile, i + ivec2(1, 0), 0).r;
	float c = texelFetch(tile, i + ivec2(0, 1), 0).r, d = texelFetch(tile, i + ivec2(1, 1), 0).r;
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`;

/** Reads fragment inputs left by place(), and the air between the eye and the ground. */
export const airLibrary = /* glsl */ `
in float vMpp;
in float vAway;
in vec3 vView;
uniform float uDist;
const vec3 HAZE = vec3(0.79, 0.835, 0.85);
// Aerial perspective (RENDER-010): the far view, and in a tilted one the distance, are seen through more air.
vec3 air(vec3 c, float mppAhead) {
	float veil = 0.12 * smoothstep(30.0, 800.0, mppAhead);
	float far = 1.0 - exp(-0.1 * max(0.0, vAway - 1.6));
	return mix(c, HAZE, veil + (1.0 - veil) * 0.9 * far);
}
`;
