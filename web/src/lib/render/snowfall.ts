import { BufferGeometry, Float32BufferAttribute, GLSL3, Points, RawShaderMaterial } from 'three';
import type { Camera } from './camera.ts';
import { hash } from './cells.ts';
import { SEASONS, swing, type Season } from './seasons.ts';
import { lightLibrary, type Shared } from './space.ts';
import { temperature } from './vegetation.ts';

/** Snowflakes in the air. */
const FLAKES = 8000;
/** Side of the box of air around the eye that holds them, m. */
const BOX = 80;

/** Snow falling past the eye, close up, where the season is cold enough for it to lie (RENDER-035). */
export class Snowfall {
	readonly points: Points<BufferGeometry, RawShaderMaterial>;

	constructor(shared: Shared) {
		const geometry = new BufferGeometry();
		const seeds = Array.from({ length: 3 * FLAKES }, (_, i) => hash(i, 7) / 2 ** 32);
		geometry.setAttribute('position', new Float32BufferAttribute(seeds, 3));
		const material = new RawShaderMaterial({
			glslVersion: GLSL3,
			vertexShader: vertex,
			fragmentShader: fragment,
			uniforms: { ...shared, uEye: { value: [0, 0, 0] }, uFall: { value: 0 }, uTall: { value: 0 } },
			transparent: true,
			depthTest: false
		});
		this.points = new Points(geometry, material);
		this.points.frustumCulled = false;
		this.points.renderOrder = 4;
	}

	/** Lets it snow at the camera, `tall` pixels high, over ground `metres` high where the snowline stands at `line`. */
	update(camera: Camera, season: Season, metres: number, line: number, tall: number): void {
		const now = temperature(line, metres) - SEASONS[season][0] * swing(line, 1000);
		const fall =
			season === 'summer' ? 0 : Math.min(1, (0.5 - now) / 3) * Math.min(1, 3 - camera.mpp);
		this.points.visible = fall > 0;
		const { x, y, z } = camera.view.position;
		const u = this.points.material.uniforms;
		u.uFall.value = fall;
		u.uTall.value = tall;
		u.uEye.value = [
			camera.x * camera.metresPerUnit + x,
			y - camera.y * camera.metresPerUnit,
			z
		].map((v) => (v / BOX) % 1);
	}
}

// The box goes with the eye, but its flakes stand in the world: one that leaves it on one side comes in on the other.
const vertex = /* glsl */ `
precision highp float;
in vec3 position; // 0 to 1
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uEye;  // in boxes
uniform float uFall; // how hard it snows, 0 to 1
uniform float uTall; // the view's height, pixels
uniform float uTime;
out float vAlpha;
void main() {
	float own = fract(97.0 * position.x);
	vec3 at = position - uEye - uTime * vec3(-0.012, 0.008, 0.012 + 0.008 * own);
	at.xy += 0.006 * sin(uTime * (0.6 + own) + 40.0 * position.yz);
	vec4 seen = vec4(mat3(viewMatrix) * (fract(at) - 0.5) * ${BOX}.0, 1.0);
	gl_Position = projectionMatrix * seen;
	gl_Position.z = 0.0;
	float size = 0.5 * uTall * projectionMatrix[1][1] * (0.12 + 0.1 * own) / max(-seen.z, 1.0); // far larger than life, or they would not show
	gl_PointSize = clamp(size, 1.5, 0.02 * uTall);
	vAlpha = own > uFall ? 0.0 : min(1.0, size / 1.5) * smoothstep(3.0, 10.0, -seen.z) * smoothstep(0.5, 0.35, length(fract(at) - 0.5));
}
`;

const fragment = /* glsl */ `
precision highp float;
in float vAlpha;
out vec4 outColour;
${lightLibrary}
void main() {
	float alpha = vAlpha * smoothstep(1.0, 0.3, length(2.0 * gl_PointCoord - 1.0));
	if (alpha < 0.01) discard;
	outColour = vec4(uNight > 0.0 ? hour(vec3(0.95)) : vec3(0.95), 0.9 * alpha);
}
`;
