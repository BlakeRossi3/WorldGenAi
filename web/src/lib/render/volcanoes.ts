import {
	Float32BufferAttribute,
	Group,
	InstancedBufferGeometry,
	Mesh,
	type DataTexture,
	type RawShaderMaterial
} from 'three';
import type { WorldDocument } from '#lib/data/contract.ts';
import type { History } from '#lib/data/history.ts';
import type { Camera } from './camera.ts';
import { material } from './easel.ts';
import { lavaMap, meltLibrary, SPRING } from './lava.ts';
import { airLibrary, lightLibrary, placeLibrary, type Shared } from './space.ts';
import { library } from './water.ts';

/** Puffs of smoke over a crater at any time. */
const PUFFS = 48;
/** Clots of melt in the air over the lake at any time. */
const SPARKS = 220;

const smokeVertex = /* glsl */ `
precision highp float;
precision highp int;
in vec2 aCorner;
uniform vec3 uCrater; // east and south of the point looked at, and up, metres
uniform vec2 uPlume;  // how thick its smoke is; 1 while it erupts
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
	float side = 6.2831853 * fract(seed * 7.3), radius = (90.0 + 850.0 * age) * (1.0 + 1.3 * uPlume.y);
	vec2 at = uCrater.xy + WIND * 5200.0 * pow(age, 1.5) + vec2(cos(side), sin(side)) * (70.0 + 300.0 * age);
	float high = uCrater.z + 60.0 + (1700.0 + 4500.0 * uPlume.y) * (1.0 - (1.0 - age) * (1.0 - age));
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
uniform vec2 uPlume;
uniform float uMpp;
out vec4 outColour;
${library}
${airLibrary}
${meltLibrary}
void main() {
	float r = length(vCorner);
	if (r > 1.0) discard;
	vec2 at = vCorner * 1.6 + vSeed * vec2(71.0, 113.0);
	float n = pnoise(at + 0.03 * uTime, 256.0) + 0.5 * pnoise(at * 2.3 - 0.05 * uTime, 256.0) + 0.25 * pnoise(at * 5.1, 256.0);
	float alpha = smoothstep(0.0, 0.75, 1.0 - r + 0.7 * n) * smoothstep(0.0, 0.2, vAge) * (1.0 - vAge);
	alpha *= uPlume.x * smoothstep(0.7, 2.5, vAway * uDist / vRadius); // never a wall in front of the eye
	if (alpha < 0.004) discard;
	vec3 out3 = normalize(vCorner.x * vAcross + vCorner.y * vUp + sqrt(1.0 - r * r) * normalize(vView) + 0.8 * n);
	vec3 c = lit(vec3(mix(0.5, 0.78, sqrt(vAge)) * (1.0 - 0.5 * uPlume.y)), // ash is darker than steam
		 daylight(0.5 + 0.5 * dot(out3, SUN), out3.z, 0.9, 1.0), vec3(0.0));
	lamps = sqrt(uPlume.x * melt(0.3) * smoothstep(0.14, 0.0, vAge) * (0.7 - 0.5 * out3.z)); // lit from below
	c = sqrt(c * c + lamps * lamps);
	outColour = vec4(air(shown(c), uMpp), 1.0) * alpha;
}
`;

// A fountain where the melt wells up: clots thrown up in bursts, each drawn out along its way, cooling as it falls.
const sparkVertex = /* glsl */ `
precision highp float;
precision highp int;
in vec2 aCorner;
uniform vec3 uCrater;
uniform float uTime;
out vec2 vCorner;
flat out float vHeat;
${placeLibrary}
float hash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
	float id = float(gl_InstanceID), beat = uTime / 7.0 + hash(id), age = 7.0 * fract(beat), seed = id + 61.0 * mod(floor(beat), 64.0);
	float burst = 0.55 + 0.45 * sin(1.1 * (uTime - age)) * sin(0.37 * (uTime - age) + 1.0);
	float side = 6.2831853 * hash(seed + 0.3), out_ = 9.0 * hash(seed + 0.5);
	vec3 way = vec3(out_ * cos(side), out_ * sin(side), (15.0 + 36.0 * hash(seed + 0.7)) * burst);
	vec3 at = vec3(uCrater.xy + vec2(${SPRING.join('.0, ')}.0), uCrater.z) + way * age;
	at.z -= 4.9 * age * age;
	way.z -= 9.8 * age;
	float size = 0.9 + 2.6 * pow(hash(seed + 0.9), 3.0);
	vec4 here = place(at.xy, at.z), next = place(at.xy + 0.12 * way.xy, at.z + 0.12 * way.z);
	vec2 along = next.xy / next.w - here.xy / here.w;
	size = max(size, 0.8 * vMpp);
	vec2 pixel = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) / here.w * size; // of this size, in the picture
	vec2 way2 = length(along / pixel) > 0.01 ? normalize(along / pixel) : vec2(0.0, 1.0);
	vec2 corner = aCorner.x * vec2(way2.y, -way2.x) + aCorner.y * way2 * (1.0 + 0.5 * length(along / pixel));
	vCorner = aCorner;
	vHeat = 1.05 - 0.07 * age;
	gl_Position = here.w > 0.0 && at.z > uCrater.z && vMpp < 14.0 ? here + vec4(corner * pixel * here.w, 0.0, 0.0) : vec4(0.0);
}
`;

const sparkFragment = /* glsl */ `
precision highp float;
in vec2 vCorner;
flat in float vHeat;
out vec4 outColour;
${lightLibrary}
${meltLibrary}
void main() {
	float r = dot(vCorner, vCorner);
	outColour = vec4(shown(sqrt(melt(vHeat - 0.25 * r))), 1.0) * smoothstep(1.0, 0.5, r);
}
`;

/** What an eruption `years` ago has left: how hot the lava is, and how much of what it burnt is still bare; an `active` volcano never quite goes out. */
export function flame(years: number, active: boolean): [heat: number, bare: number] {
	return [
		Math.max(active ? 1 : 0, Math.min(1, (45 - years) / 35)),
		Math.max(active ? 1 : 0, Math.min(1, (700 - years) / 500))
	];
}

/** The volcanoes of a world: their smoke and sparks, and where lava lies around the nearest, for the ground (uFire, uLava). */
export class Volcanoes {
	readonly group = new Group();
	private told?: () => void;
	private craters: {
		x: number;
		y: number;
		metres: number;
		cell: number;
		active: boolean;
		/** How hot its lava is, and how much of what it burnt is bare. */
		flame: number[];
		uniforms: { uCrater: { value: number[] }; uPlume: { value: number[] } };
		lava: DataTexture;
		plume: Mesh<InstancedBufferGeometry, RawShaderMaterial>[];
	}[] = [];

	/** `summits` and `lava` as loadSummits and loadLava give them. */
	constructor(
		{ map, ranges, volcanoes }: WorldDocument,
		summits: Promise<number[][]>,
		lava: Promise<number[][][]>,
		private readonly shared: Shared
	) {
		const cards = (count: number) => {
			const geometry = new InstancedBufferGeometry();
			geometry.instanceCount = count;
			geometry.setAttribute('aCorner', new Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
			geometry.setIndex([0, 1, 2, 0, 2, 3]);
			return geometry;
		};
		const kinds = [
			{ geometry: cards(SPARKS), vertex: sparkVertex, fragment: sparkFragment },
			{ geometry: cards(PUFFS), vertex: smokeVertex, fragment: smokeFragment }
		];
		void Promise.all([summits, lava]).then(([all, flows]) => {
			this.craters = all.slice(ranges.length).flatMap(([x, y, metres], i) => {
				const uniforms = {
					...shared,
					uCrater: { value: [0, 0, metres - 240] },
					uPlume: { value: [0.8, 0] }
				};
				const plume = kinds.map(({ geometry, vertex, fragment }, k) => {
					const mesh = new Mesh(
						geometry,
						material(vertex, fragment, uniforms, {
							transparent: true,
							premultipliedAlpha: true,
							depthWrite: false
						})
					);
					mesh.frustumCulled = false;
					mesh.renderOrder = 4 + k; // over ground, water and shadows; smoke over sparks
					this.group.add(mesh);
					return mesh;
				});
				const perUnit = 1000 * map.kilometresPerUnit;
				const { cell, active } = volcanoes[i];
				const heat = flame(Infinity, active);
				return [
					{
						x,
						y,
						metres,
						cell,
						active,
						flame: heat,
						uniforms,
						plume,
						lava: lavaMap(flows[i] ?? [], x, y, perUnit)
					}
				];
			});
			this.told?.();
		});
	}

	/** Shows them as `history` has left them by `year`. */
	tell({ doc }: History, year: number): void {
		this.told = () => {
			for (const crater of this.craters) {
				const last = doc.disasters.findLast(
					(d) => d.blow === 1 && d.cell === crater.cell && d.year <= year
				);
				const ago = last ? year - last.year : Infinity;
				crater.flame = flame(ago, crater.active);
				const erupts = Math.max(0, 1 - ago / 4);
				crater.uniforms.uPlume.value = [0.8 * crater.flame[0] + 0.15 * erupts, erupts];
			}
		};
		this.told();
	}

	/** Places them for a frame; from too far off to see, they are left out. */
	update(camera: Camera): void {
		const { uFire, uLava, uFlame } = this.shared;
		let nearest = 60 * camera.distance;
		uFire.value = [0, 0, 0];
		for (const { x, y, metres, flame, uniforms, lava, plume } of this.craters) {
			const [east, south] = [x - camera.x, y - camera.y].map((d) => d * camera.metresPerUnit);
			const away = Math.hypot(east, south);
			uniforms.uCrater.value = [east, south, metres - 240];
			for (const mesh of plume)
				mesh.visible = flame[0] > 0 && camera.mpp < 500 && away < 40 * camera.distance;
			if (flame[1] > 0 && away < nearest) {
				nearest = away;
				[uFire.value, uLava.value, uFlame.value] = [[east, south, metres], lava, flame];
			}
		}
	}

	destroy(): void {
		for (const { plume, lava } of this.craters) {
			lava.dispose();
			for (const mesh of plume) {
				mesh.geometry.dispose();
				mesh.material.dispose();
			}
		}
	}
}
