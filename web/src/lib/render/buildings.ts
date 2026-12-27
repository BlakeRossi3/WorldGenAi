import {
	Float32BufferAttribute,
	Group,
	InstancedBufferGeometry,
	InstancedInterleavedBuffer,
	InterleavedBufferAttribute,
	Mesh
} from 'three';
import { BORDER, type TerrainTile } from '#lib/data/tiles.ts';
import { material } from './easel.ts';
import { seasonLibrary, swing } from './seasons.ts';
import { airLibrary, lightLibrary, placeLibrary, type Shared } from './space.ts';
import { temperature } from './vegetation.ts';

/*
 * Houses, churches, walls, castles and bridges (ZOOM-005, D-058): one instance a building, all of one shape: four walls under
 * a roof whose ridge runs along the longer side. Towers' ridges shrink to a point, and walls' and keeps' roofs are flat.
 * What the walls and roofs are made of is worked out from where on them a pixel lies. A second pass casts the building's
 * shadow to the south-east, as trees' are (trees.ts).
 */

/** Floats a building in raise's output. */
const STRIDE = 16;

/**
 * A tile's buildings as the shaders take them, STRIDE floats each: x, y (metres from the tile's corner), the way the longer
 * side runs, its length, the shorter side's, height of the walls, kind, look (0–1), the ground's height (m) and its rise
 * over run east and south, the shares of the sun and the sky its hills leave it, and the year's mean temperature and its swing.
 */
export function raise(
	{ buildings, elevation, shadow, sky, rain }: TerrainTile,
	size: number,
	pixel: number,
	line: number
): Float32Array<ArrayBuffer> {
	const out = new Float32Array(buildings.length * STRIDE);
	const at = (i: number, j: number) => elevation[(j + BORDER) * (size + 2 * BORDER) + i + BORDER];
	buildings.forEach(({ x, y, way: [e, s], width, depth, height, kind, look }, k) => {
		const [i, j] = [Math.floor(x * size), Math.floor(y * size)];
		const p = j * size + i;
		out.set(
			[
				...[x * size * pixel, y * size * pixel],
				...(width >= depth ? [e, s, width, depth] : [-s, e, depth, width]),
				...[height, kind, look / 255, at(i, j)],
				(at(i + 1, j) - at(i - 1, j)) / (2 * pixel),
				(at(i, j + 1) - at(i, j - 1)) / (2 * pixel),
				...[1 - shadow[p] / 255, sky[p] / 255],
				...[temperature(line, at(i, j)), swing(line, 16 * rain[p])]
			],
			k * STRIDE
		);
	});
	return out;
}

const vertexHead = /* glsl */ `
precision highp float;
precision highp int;
in vec3 aPosition; // along the longer side and across it, -1 to 1; 0 at the foot of the walls, 1 at the eaves, 2 on the ridge
in vec3 aNormal;   // along, across, up; z 1 on a roof
in vec4 aPlace;    // x, y (metres from the tile's corner), the way of the longer side
in vec4 aSize;     // length, breadth, height (m), kind
in vec4 aGround;   // look, height of the ground (m), its rise over run east and south
in vec4 aLight;    // shares of the sun and of the sky; the year's mean temperature and how far winter falls below it, C
uniform vec2 uCorner; // the tile's corner, metres from the point looked at
uniform float uGrown; // 0 to 1 as they rise out of the ground
${placeLibrary}
// Height of the roof above the eaves, and the length of its ridge as a share of the building's.
vec2 roof(int kind) {
	return kind == 3 ? vec2(2.4 * aSize.y, 0.0) : kind == 5 ? vec2(0.8 * aSize.y, 0.0) : kind == 4 || kind > 5 ? vec2(0.0, 1.0)
		: vec2((kind == 0 ? 0.6 : 0.68) * aSize.y, kind == 0 ? 0.8 : 1.0);
}
`;

const vertex = /* glsl */ `${vertexHead}
${seasonLibrary}
flat out float vSnow;
out vec2 vFace;        // metres along the face, and up from the ground
out vec3 vNormal;      // east, south, up
flat out vec4 vSize;   // the face's length, height of the eaves; kind, look
flat out vec2 vLight;
flat out float vRoof;
void main() {
	int kind = int(aSize.w + 0.5);
	vec2 along = aPlace.zw, across = vec2(-along.y, along.x), top = roof(kind), half_ = 0.5 * aSize.xy;
	vec3 at = vec3(aPosition.xy * half_, aPosition.z < 0.5 ? -3.5 : aSize.z);
	vec3 n = aNormal;
	vRoof = aNormal.z;
	if (aPosition.z > 1.5) {
		if (vRoof > 0.5) at = vec3(aPosition.x * (top.y * half_.x + (top.y < 1.0 ? 0.0 : 0.35)), 0.0, aSize.z + top.x);
		else at.z += top.y < 1.0 ? 0.0 : top.x; // the gable
	}
	else if (vRoof > 0.5) at += vec3(0.35 * aPosition.xy, -0.35 * top.x / half_.y) * step(0.01, top.x); // the eaves stand out
	if (vRoof > 0.5) n = normalize(vec3(n.xy * max(top.x, 1e-3), n.x != 0.0 ? half_.x * (1.0 - top.y) + 1e-4 : half_.y));
	vSize = vec4(aNormal.x != 0.0 ? aSize.y : aSize.x, aSize.z, aSize.w, aGround.x);
	vFace = vec2(aNormal.x != 0.0 ? at.y : at.x, at.z);
	vNormal = vec3(n.x * along + n.y * across, n.z);
	vLight = aLight.xy;
	vSnow = snowed(aLight.z - uSeason.x * aLight.w, 1000.0);
	if (aNormal.x * vRoof != 0.0 && top.y == 1.0) at = vec3(0.0); // no hipped end over a gable
	gl_Position = place(uCorner + aPlace.xy + at.x * along + at.y * across, aGround.y + uGrown * at.z / uLift);
}
`;

const fragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vFace;
in vec3 vNormal;
flat in vec4 vSize;
flat in vec2 vLight;
flat in float vRoof;
flat in float vSnow;
out vec4 outColour;
uniform float uMpp;
${lightLibrary}
${airLibrary}
const vec3 BOUNCE = vec3(0.13, 0.1, 0.05); // what sunlit streets and walls around throw back
float hash(float a) { return fract(sin(a * 127.1 + 3.7) * 43758.5453); }
// 1 on lines 'wide' metres across, 'apart' metres from each other; the average where they are too fine to see.
float lines(float x, float apart, float wide, float pixel) {
	float d = abs(fract(x / apart + 0.5) - 0.5) * apart, seen = smoothstep(1.0, 3.0, apart / pixel);
	return mix(wide / apart, 1.0 - smoothstep(0.5 * wide, 0.5 * wide + pixel, d), seen);
}
void main() {
	int kind = int(vSize.z + 0.5);
	float look = vSize.w, own = hash(look), pixel = vMpp;
	vec3 c;
	float sky = 1.0;
	if (vRoof > 0.5) {
		vec3 tiles = mix(vec3(0.62, 0.38, 0.27), vec3(0.5, 0.35, 0.27), own), slate = vec3(0.44, 0.43, 0.42);
		c = kind == 0 ? mix(vec3(0.62, 0.53, 0.35), vec3(0.45, 0.4, 0.32), own) // straw, greyer with age
			: kind == 1 ? (hash(look + 0.3) < 0.86 ? tiles : slate) : kind == 2 || kind == 3 || kind == 5 ? slate : vec3(0.56, 0.53, 0.48);
		if (kind == 7) c = vec3(0.6, 0.54, 0.44);
		// Courses of tiles or thatch.
		if (vNormal.z < 0.99) c *= 1.0 - (kind == 0 ? 0.12 : 0.2) * lines(vFace.y, kind == 0 ? 0.7 : 0.3, 0.1, pixel);
		c *= 0.92 + 0.16 * hash(floor(vFace.x / 0.9) + 7.0 * floor(vFace.y / 0.4)) * smoothstep(0.5, 0.2, pixel) + 0.08 * smoothstep(0.2, 0.5, pixel);
	} else if (kind == 0 || kind == 1) {
		// Limewash between timbers, on a foot of stone, with doors and windows.
		c = mix(vec3(0.83, 0.78, 0.66), kind == 0 ? vec3(0.66, 0.57, 0.44) : vec3(0.8, 0.68, 0.5), hash(look + 0.7));
		float storey = 2.7, bay = vSize.x / max(1.0, floor(vSize.x / 1.7));
		float beam = max(lines(vFace.x - 0.5 * vSize.x, bay, 0.18, pixel), lines(vFace.y, storey, 0.22, pixel));
		c = mix(c, vec3(0.27, 0.2, 0.14), (kind == 1 ? 0.85 : 0.4) * beam * step(0.3, hash(look + 0.1)));
		vec2 cell = vec2((vFace.x - 0.5 * vSize.x) / bay, vFace.y / storey), in_ = abs(fract(cell) - 0.5) * vec2(bay, storey);
		float window = step(kind == 0 ? 0.7 : 0.45, hash(floor(cell.x) * 3.1 + floor(cell.y) * 5.7 + look * 40.0)) * step(vFace.y, vSize.y);
		window *= mix(0.12, (1.0 - smoothstep(0.4, 0.4 + pixel, in_.x)) * (1.0 - smoothstep(0.55, 0.55 + pixel, in_.y)), smoothstep(1.2, 0.5, pixel));
		c = mix(c, vec3(0.1, 0.1, 0.12), window);
		if (uNight > 0.0) lamps = window * step(0.5, hash(floor(cell.x) * 1.7 + floor(cell.y) * 9.1 + look * 23.0)) * vec3(1.35, 0.82, 0.32);
		if (vFace.y < 0.6) c = vec3(0.5, 0.47, 0.42);
	} else {
		// Coursed stone.
		c = mix(vec3(0.66, 0.62, 0.54), vec3(0.55, 0.53, 0.5), own);
		c *= 1.0 - 0.22 * max(lines(vFace.y, 0.55, 0.06, pixel), lines(vFace.x + 0.45 * floor(vFace.y / 0.55), 0.9, 0.05, pixel));
		c *= 0.88 + 0.2 * hash(floor(vFace.y / 0.55) * 3.3 + floor((vFace.x + 0.45 * floor(vFace.y / 0.55)) / 0.9)) * smoothstep(0.9, 0.4, pixel) + 0.1 * smoothstep(0.4, 0.9, pixel);
		if (kind == 2 || kind == 3) {
			// Tall windows, round at the top.
			float bay = vSize.x / max(1.0, floor(vSize.x / 4.0)), high = 0.75 * vSize.y;
			vec2 at = vec2((fract((vFace.x - 0.5 * vSize.x) / bay) - 0.5) * bay, max(vFace.y - high + 0.6, 0.0));
			float window = (1.0 - smoothstep(0.6, 0.6 + pixel, length(at))) * smoothstep(0.25 * vSize.y, 0.25 * vSize.y + pixel, vFace.y);
			c = mix(c, vec3(0.12, 0.13, 0.17), window);
			lamps = window * vec3(0.85, 0.48, 0.18);
		} else if (kind == 7) {
			// Arches: the river runs under them.
			float span = vSize.x / max(1.0, floor(vSize.x / 14.0 + 0.5)), x = (fract((vFace.x - 0.5 * vSize.x) / span) - 0.5) * span;
			if (length(vec2(x / (0.42 * span), max(vFace.y, 0.0) / (vSize.y - 0.8))) < 1.0) discard;
		} else if (vFace.y > vSize.y - 0.9 && lines(vFace.x, 1.8, 0.8, pixel) > 0.5 && pixel < 0.6) discard; // battlements
	}
	vec3 n = normalize(vNormal);
	// Snow slides off here and there, sooner on the sunny side.
	if (vRoof > 0.5) c = mix(c, vec3(0.88, 0.91, 0.95), vSnow * (0.65 + 0.3 * own) * (1.0 - 0.35 * max(0.0, dot(n.xy, SUN.xy))));
	sky = vLight.y * (vRoof > 0.5 ? 1.0 : mix(0.45, 0.9, clamp(vFace.y / 4.0, 0.0, 1.0)));
	outColour = vec4(air(shown(lit(c, daylight(dot(n, SUN), n.z, vLight.x, sky) + BOUNCE * vLight.x * sky, vec3(0.0))), uMpp), 1.0);
}
`;

const shadowVertex = /* glsl */ `${vertexHead}
out vec2 vQ;           // metres from the building's middle, east and south
flat out vec4 vBox;    // the way of the longer side, half its length and half its breadth
flat out vec2 vCast;   // where the top's shadow falls
void main() {
	int kind = int(aSize.w + 0.5);
	vCast = vec2(0.495) * (aSize.z + 0.6 * roof(kind).x);
	if (kind == 7) vCast *= 0.4;
	vBox = vec4(aPlace.zw, 0.5 * aSize.xy + 0.2);
	float reach = length(vBox.zw) + 1.5;
	vQ = mix(vec2(-reach), vCast + reach, 0.5 + 0.5 * aPosition.xy) * uGrown;
	gl_Position = lifted(place(uCorner + aPlace.xy + vQ, aGround.y + dot(aGround.zw, vQ)), 1.5);
}
`;

const shadowFragment = /* glsl */ `
precision highp float;
in vec2 vQ;
in float vMpp;
in float vAway;
flat in vec4 vBox;
flat in vec2 vCast;
out vec4 outColour;
// How far q lies beyond the box swept along the cast, seen along one axis.
float beyond(vec2 axis, float half_) {
	float q = dot(vQ, axis), s = dot(vCast, axis);
	return max(min(s, 0.0) - half_ - q, q - max(s, 0.0) - half_);
}
void main() {
	vec2 u = vBox.xy, v = vec2(-u.y, u.x), w = normalize(vec2(-vCast.y, vCast.x));
	float d = max(max(beyond(u, vBox.z), beyond(v, vBox.w)), beyond(w, abs(dot(u, w)) * vBox.z + abs(dot(v, w)) * vBox.w));
	float soft = max(vMpp, 0.3), a = 1.0 - smoothstep(-soft, soft, d);
	if (a <= 0.002) discard;
	outColour = vec4(0.02, 0.03, 0.06, 1.0) * (0.45 * a * exp(-0.1 * max(0.0, vAway - 1.6)));
}
`;

/** Corners of the walls, the gables and the slopes of the roof, as aPosition has them, with their normals. */
const shape = (() => {
	const position: number[] = [];
	const normal: number[] = [];
	const index: number[] = [];
	const face = (n: number[], ...corners: number[][]) => {
		const first = position.length / 3;
		for (const corner of corners) {
			position.push(...corner);
			normal.push(...n);
		}
		for (let k = 2; k < corners.length; k++) index.push(first, first + k - 1, first + k);
	};
	for (const s of [-1, 1]) {
		face([0, s, 0], [-1, s, 0], [1, s, 0], [1, s, 1], [-1, s, 1]);
		face([s, 0, 0], [s, -1, 0], [s, 1, 0], [s, 1, 1], [s, 0, 2], [s, -1, 1]);
		face([0, s, 1], [-1, s, 1], [1, s, 1], [1, 0, 2], [-1, 0, 2]);
		face([s, 0, 1], [s, -1, 1], [s, 1, 1], [s, 0, 2]); // where the ridge is short, a hipped end
	}
	return { position, normal, index };
})();

/** The houses of a tile. */
export type Houses = ReturnType<typeof houseMeshes>;

/** A tile's buildings and their shadows, from raise's output. */
export function houseMeshes(shared: Shared, buildings: Float32Array) {
	const buffer = new InstancedInterleavedBuffer(buildings, STRIDE);
	const instanced = (position: number[], normal: number[], index: number[]) => {
		const geometry = new InstancedBufferGeometry();
		geometry.instanceCount = buildings.length / STRIDE;
		geometry.setAttribute('aPosition', new Float32BufferAttribute(position, 3));
		geometry.setAttribute('aNormal', new Float32BufferAttribute(normal, 3));
		for (const [name, size, offset] of [
			['aPlace', 4, 0],
			['aSize', 4, 4],
			['aGround', 4, 8],
			['aLight', 4, 12]
		] as const)
			geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, size, offset));
		geometry.setIndex(index);
		return geometry;
	};
	const uniforms = { ...shared, uCorner: { value: [0, 0] }, uGrown: { value: 1 } };
	const walls = new Mesh(
		instanced(shape.position, shape.normal, shape.index),
		material(vertex, fragment, uniforms, { side: 2 })
	);
	const shadows = new Mesh(
		instanced(
			[-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
			new Array<number>(12).fill(0),
			[0, 1, 2, 0, 2, 3]
		),
		material(shadowVertex, shadowFragment, uniforms, {
			transparent: true,
			premultipliedAlpha: true,
			depthWrite: false,
			side: 2
		})
	);
	const group = new Group();
	[walls, shadows].forEach((mesh, k) => {
		mesh.renderOrder = k ? 3 : -1;
		mesh.frustumCulled = false;
		group.add(mesh);
	});
	return {
		group,
		uniforms,
		destroy: () => {
			for (const mesh of [walls, shadows]) {
				mesh.geometry.dispose();
				mesh.material.dispose();
			}
		}
	};
}
