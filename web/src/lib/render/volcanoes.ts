import {
	Float32BufferAttribute,
	Group,
	InstancedBufferGeometry,
	Mesh,
	type RawShaderMaterial
} from 'three';
import type { WorldDocument } from '#lib/data/contract.ts';
import type { Camera } from './camera.ts';
import { material } from './easel.ts';
import { airLibrary, placeLibrary, type Shared } from './space.ts';
import { library } from './water.ts';

/** Puffs of smoke over a crater at any time. */
const PUFFS = 48;
/** Radius of the lake of lava, metres; the engine's crater floor is a little wider (TerrainDetail.Volcanoes.cs). */
const LAKE = 150;

/** What an active volcano does to the ground's colour `c` at `p`, metres from the middle of its crater (RENDER-030). */
export const lavaLibrary = /* glsl */ `
vec3 burnt(vec3 c, vec2 p) {
	float r = length(p), ragged = seenNoise(p, 256.0) + 0.6 * seenNoise(p, 64.0);
	// Ash, warm enough to melt the snow around the crater.
	float light = dot(c, vec3(0.3, 0.6, 0.1));
	c = mix(c, vec3(0.3, 0.27, 0.26) * (0.45 + 0.8 * light), 0.9 * smoothstep(1500.0, 500.0, r + 500.0 * ragged));
	// A crust in slow plates, with the melt shining between them; from afar, their mean.
	vec2 at = p + 24.0 * vec2(noiseAt(p + 3.0 * uTime, 64.0), noiseAt(p - 3.0 * uTime + 50.0, 64.0));
	float plates = resolved(32.0), pulse = 0.85 + 0.3 * noiseAt(p + 11.0 * uTime, 256.0);
	float hot = 0.42;
	if (plates > 0.0) {
		vec4 q = cells(at / 42.0);
		float wide = 0.16 + 0.3 * noiseAt(p + 5.0 * uTime, 64.0); // some cracks gape, some have closed
		hot = mix(hot, 1.0 - smoothstep(0.0, max(wide, 0.03), q.x + 0.12 * noiseAt(p, 8.0)) + 0.3 * smoothstep(0.3, 0.9, q.w), plates);
	}
	vec3 melt = mix(vec3(0.12, 0.05, 0.04), vec3(1.5, 0.62, 0.12), clamp(hot * pulse, 0.0, 1.0)) + vec3(0.0, 0.5, 0.3) * max(hot - 0.75, 0.0);
	c += (0.35 + c) * vec3(0.95, 0.27, 0.05) * pulse * exp(-r * r / 90000.0); // on the walls
	return mix(c, melt, 1.0 - smoothstep(-6.0, 6.0, r - ${LAKE}.0 - 45.0 * ragged));
}
`;

const smokeVertex = /* glsl */ `
precision highp float;
precision highp int;
in vec2 aCorner;
uniform vec3 uCrater; // east and south of the point looked at, and up, metres
uniform float uTime;
const vec2 WIND = vec2(0.92, 0.39);
out vec2 vCorner;
out vec3 vAcross;
out vec3 vUp;
flat out float vAge;
flat out float vSeed;
flat out float vRadius;
${placeLibrary}
void main() {
	float seed = fract(float(gl_InstanceID) * 0.618034);
	float age = fract((float(gl_InstanceID) + 0.7 * seed) / ${PUFFS}.0 + uTime / 200.0);
	float side = 6.2831853 * fract(seed * 7.3), radius = 90.0 + 850.0 * age;
	vec2 at = uCrater.xy + WIND * 5200.0 * pow(age, 1.5) + vec2(cos(side), sin(side)) * (70.0 + 300.0 * age);
	float high = uCrater.z + 60.0 + 1700.0 * (1.0 - (1.0 - age) * (1.0 - age));
	vCorner = aCorner;
	vAge = age;
	vSeed = seed;
	vRadius = radius;
	vAcross = vec3(viewMatrix[0][0], -viewMatrix[1][0], viewMatrix[2][0]); // the screen's, as east, south, up
	vUp = vec3(viewMatrix[0][1], -viewMatrix[1][1], viewMatrix[2][1]);
	vec3 corner = radius * (aCorner.x * vAcross + aCorner.y * vUp);
	gl_Position = lifted(place(at + corner.xy, high + corner.z / uLift), radius); // so the ground behind doesn't cut it
}
`;

const smokeFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vCorner;
in vec3 vAcross;
in vec3 vUp;
flat in float vAge;
flat in float vSeed;
flat in float vRadius;
uniform float uMpp;
out vec4 outColour;
${library}
${airLibrary}
void main() {
	float r = length(vCorner);
	if (r > 1.0) discard;
	vec2 at = vCorner * 1.6 + vSeed * vec2(71.0, 113.0);
	float n = pnoise(at + 0.03 * uTime, 256.0) + 0.5 * pnoise(at * 2.3 - 0.05 * uTime, 256.0) + 0.25 * pnoise(at * 5.1, 256.0);
	float alpha = smoothstep(0.0, 0.75, 1.0 - r + 0.7 * n) * smoothstep(0.0, 0.06, vAge) * (1.0 - vAge);
	alpha *= 0.8 * smoothstep(0.7, 2.5, vAway * uDist / vRadius); // never a wall in front of the eye
	if (alpha < 0.004) discard;
	vec3 out3 = normalize(vCorner.x * vAcross + vCorner.y * vUp + sqrt(1.0 - r * r) * normalize(vView) + 0.8 * n);
	vec3 c = lit(vec3(mix(0.5, 0.78, sqrt(vAge))), daylight(0.5 + 0.5 * dot(out3, SUN), out3.z, 0.9, 1.0), vec3(0.0));
	c += vec3(0.5, 0.14, 0.02) * smoothstep(0.12, 0.0, vAge); // lit from below
	outColour = vec4(air(shown(c), uMpp), 1.0) * alpha;
}
`;

/** The active volcanoes of a world: their smoke, and where the lava in the nearest crater lies, for the ground (uFire). */
export class Volcanoes {
	readonly group = new Group();
	private readonly geometry = new InstancedBufferGeometry();
	private craters: {
		x: number;
		y: number;
		smoke: Mesh<InstancedBufferGeometry, RawShaderMaterial>;
	}[] = [];

	/** `summits` as loadSummits gives them. */
	constructor(
		{ ranges, volcanoes }: WorldDocument,
		summits: Promise<number[][]>,
		private readonly shared: Shared
	) {
		this.geometry.instanceCount = PUFFS;
		this.geometry.setAttribute(
			'aCorner',
			new Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2)
		);
		this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
		void summits.then((all) => {
			this.craters = all.slice(ranges.length).flatMap(([x, y, metres], i) => {
				if (!volcanoes[i].active) return [];
				const uniforms = { ...shared, uCrater: { value: [0, 0, metres - 240] } };
				const smoke = new Mesh(
					this.geometry,
					material(smokeVertex, smokeFragment, uniforms, {
						transparent: true,
						premultipliedAlpha: true,
						depthWrite: false
					})
				);
				smoke.frustumCulled = false;
				smoke.renderOrder = 4; // over ground, water and shadows
				this.group.add(smoke);
				return [{ x, y, smoke }];
			});
		});
	}

	/** Places them for a frame; from too far off to see, they are left out. */
	update(camera: Camera): void {
		let nearest = 60 * camera.distance;
		this.shared.uFire.value = [0, 0, 0];
		for (const { x, y, smoke } of this.craters) {
			const [east, south] = [x - camera.x, y - camera.y].map((d) => d * camera.metresPerUnit);
			const away = Math.hypot(east, south);
			const [at] = [smoke.material.uniforms.uCrater.value as number[]];
			[at[0], at[1]] = [east, south];
			smoke.visible = camera.mpp < 500 && away < 40 * camera.distance;
			if (away < nearest) [nearest, this.shared.uFire.value] = [away, [east, south, 1]];
		}
	}

	destroy(): void {
		this.geometry.dispose();
		for (const { smoke } of this.craters) smoke.material.dispose();
	}
}
