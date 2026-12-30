import {
	BufferGeometry,
	Float32BufferAttribute,
	Group,
	InstancedBufferGeometry,
	InstancedInterleavedBuffer,
	InterleavedBufferAttribute,
	Mesh
} from 'three';
import { smooth } from './cells.ts';
import { material } from './easel.ts';
import { noise } from './vegetation.ts';
import { rockLibrary, stoneLibrary } from './rock.ts';
import { airLibrary, lightLibrary, placeLibrary, type Shared } from './space.ts';
import { CASTS } from './sun.ts';

/*
 * Rocks that stand on their own (TIME-062): the stones of rings and graves, and crags with a cave in them. One rough shape for
 * all stones and one for all crags, stretched, turned and mirrored so that no two look alike.
 */

/** Floats a rock: the middle of its foot (metres from the corner), the way it faces; length, breadth and height, whether it has a cave; a look, the ground's height, which stone the country has and how dry it is; a fire's glow within. */
export const ROCK_STRIDE = 13;

/** A boulder a metre across each way from its middle and a metre high, or one with a cave to the east: corners x, y, z and how deep inside the cave each lies, 0 to 1. */
export function boulder(cave: boolean) {
	const [around, up] = cave ? [144, 56] : [20, 11];
	const corners: number[] = [];
	const index: number[] = [];
	const rough = (x: number, y: number, z: number, wave: number, seed: number) =>
		noise((x + 0.7 * z) / wave + 9, (y - 0.6 * z) / wave + 9, seed) - 0.5;
	for (let j = 0; j <= up; j++)
		for (let i = 0; i <= around; i++) {
			const [turn, rise] = [2 * Math.PI * ((i % around) / around - 0.5), -0.3 + (1.87 * j) / up];
			// Blockier than a ball.
			const flat = Math.cos(rise) ** 0.55;
			const block = (Math.abs(Math.cos(turn)) ** 3 + Math.abs(Math.sin(turn)) ** 3) ** (-1 / 3);
			const [x, y, z] = [
				block * flat * Math.cos(turn),
				block * flat * Math.sin(turn),
				Math.sign(rise) * Math.abs(Math.sin(rise)) ** 0.8
			];
			let far = 0.95 + 0.3 * rough(x, y, z, 0.75, 61) + 0.2 * rough(x, y, z, 0.3, 62);
			let deep = 0;
			if (cave) {
				// Beds stand out, one a little more than the next.
				const bed = 7 * z + 1.5 * rough(x, y, z, 0.8, 63);
				far += 0.07 * (rough(Math.floor(bed), 0, 0, 0.37, 64) + 0.5 * (bed % 1)) * smooth(z / 0.2);
				far += 0.1 * rough(x, y, z, 0.1, 65);
				const ragged = 1 + 0.5 * rough(x, y, z, 0.35, 66) + 0.35 * rough(x, y, z, 0.12, 67);
				const off = Math.hypot(turn / 0.4, Math.max(z - 0.1, 0) / 0.6) * ragged;
				deep = smooth((1.06 - off) / 0.2);
			}
			corners.push(x * far * (1 - 0.62 * deep), y * far * (1 - 0.45 * deep), z * far, deep);
		}
	for (let j = 0; j < up; j++)
		for (let i = 0; i < around; i++) {
			const [a, b] = [j * (around + 1) + i, (j + 1) * (around + 1) + i];
			index.push(a, a + 1, b + 1, a, b + 1, b);
		}
	return { corners, index };
}

const vertex = /* glsl */ `
precision highp float;
in vec4 aCorner; // of the shape, and how deep in the cave
in vec3 aNormal;
in vec4 aPlace;  // where its foot is, metres from the corner, and the way it faces
in vec4 aSize;   // length, breadth, height (m); 1 with a cave
in vec4 aGround; // look, height of the ground (m); which stone, how dry
in float aGlow;
uniform vec2 uCorner;
uniform float uTime;
${placeLibrary}
out vec3 vAt;    // metres from the middle of its foot
out vec3 vNormal;
out float vDeep;
flat out vec4 vRock;
flat out float vGlow;
void main() {
	float mirror = aGround.x < 0.5 ? -1.0 : 1.0, turn = aSize.w > 0.5 ? 0.0 : 6.2832 * aGround.x;
	mat2 own = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)), way = mat2(aPlace.zw, vec2(-aPlace.w, aPlace.z));
	vec3 half_ = vec3(0.5 * aSize.xy, aSize.z);
	// Stones are turned before they are stretched, a crag is not turned at all.
	vAt = vec3(own * (aCorner.xy * vec2(1.0, mirror)), aCorner.z) * half_;
	vec3 n = vec3(own * (aNormal.xy * vec2(1.0, mirror)), aNormal.z) / half_;
	vNormal = normalize(vec3(way * n.xy, n.z));
	vAt.xy = way * vAt.xy;
	vDeep = aCorner.w;
	vRock = vec4(aSize.w, aGround.x, aGround.zw);
	vGlow = aGlow * (1.0 + 0.15 * sin(9.0 * uTime) * sin(4.3 * uTime));
	gl_Position = place(uCorner + aPlace.xy + vAt.xy, aGround.y + vAt.z / uLift);
}
`;

const fragment = /* glsl */ `
precision highp float;
in vec3 vAt;
in vec3 vNormal;
in float vDeep;
flat in vec4 vRock;
flat in float vGlow;
uniform float uMpp;
uniform vec4 uCast;
out vec4 outColour;
${lightLibrary}
${airLibrary}
${stoneLibrary}
${rockLibrary}
void main() {
	if (uCast.w > 0.0) {
		outColour = vec4(0.0);
		return;
	}
	// The grain of the rock (rock.ts), laid on from the side it faces.
	vec3 n = normalize(vNormal), side = abs(n), f;
	vec3 at = vAt + 50.0 * vRock.y;
	float pixel = max(vMpp, 0.004);
	if (side.z > max(side.x, side.y)) (f = facets(at.xy, pixel), n += vec3(f.xy, 0.0));
	else if (side.x > side.y) (f = facets(at.yz, pixel), n += vec3(0.0, f.xy));
	else (f = facets(at.xz, pixel), n += vec3(f.x, 0.0, f.y));
	n = normalize(n);
	float broad = texture(uRock, at.xy / 23.0 + at.z / 9.0).b - 0.5;
	vec3 c = countryStone(vRock.z, vRock.w) * (1.0 + 0.9 * f.z + 0.8 * broad);
	c = mix(c, vec3(0.62, 0.62, 0.5), 0.35 * smoothstep(0.02, 0.12, broad + 0.3 * f.z) * (1.0 - vRock.w)); // lichen
	// Grass on what is level, soot over a cave where someone lives.
	c = mix(c, mix(vec3(0.33, 0.35, 0.18), vec3(0.55, 0.48, 0.32), vRock.w) * (1.0 + 1.6 * f.z + broad), 0.85 * vRock.x * (1.0 - vDeep) * smoothstep(0.72, 0.86, vNormal.z + 1.2 * broad));
	c *= 1.0 - (0.35 + 0.3 * step(0.01, vGlow)) * smoothstep(0.0, 0.5, vDeep);
	float open_ = (1.0 - 0.93 * smoothstep(0.1, 1.0, vDeep)) * mix(0.55, 1.0, smoothstep(0.0, 1.2, vAt.z)), sun = 1.0 - smoothstep(0.2, 0.8, vDeep);
	vec3 light = daylight(dot(n, SUN), n.z, sun, open_) + vGlow * vDeep * vec3(1.0, 0.42, 0.12) * exp(-0.35 * vAt.z);
	outColour = vec4(air(shown(lit(c, light, vec3(0.0))), uMpp), unsunned(dot(n, SUN), n.z, sun, open_));
}
`;

const shapes = [false, true].map((cave) => {
	const { corners, index } = boulder(cave);
	const plain = new BufferGeometry();
	const at = corners.filter((_, k) => k % 4 < 3);
	plain.setAttribute('position', new Float32BufferAttribute(at, 3)).setIndex(index);
	plain.computeVertexNormals();
	const normal = plain.getAttribute('normal');
	return { corners, index, normal };
});

/** The rocks and crags of some works. */
export type Rocks = ReturnType<typeof rockMeshes>;

/** Rocks from ROCK_STRIDE floats each. */
export function rockMeshes(shared: Shared, rocks: number[][]) {
	const uniforms = { ...shared, uCorner: { value: [0, 0] } };
	const look = material(vertex, fragment, uniforms, { side: 2 });
	const group = new Group();
	shapes.forEach(({ corners, index, normal }, cave) => {
		const ours = rocks.filter((rock) => rock[7] === cave);
		if (!ours.length) return;
		const geometry = new InstancedBufferGeometry();
		geometry.setAttribute('aCorner', new Float32BufferAttribute(corners, 4));
		geometry.setAttribute('aNormal', normal);
		const buffer = new InstancedInterleavedBuffer(Float32Array.from(ours.flat()), ROCK_STRIDE);
		['aPlace', 'aSize', 'aGround'].forEach((name, k) =>
			geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, 4 * k))
		);
		geometry.setAttribute('aGlow', new InterleavedBufferAttribute(buffer, 1, 12));
		geometry.setIndex(index);
		const mesh = new Mesh(geometry, look);
		mesh.renderOrder = -1;
		mesh.frustumCulled = false;
		mesh.layers.enable(CASTS);
		group.add(mesh);
	});
	return {
		group,
		uniforms,
		destroy: () => {
			for (const mesh of group.children) (mesh as Mesh).geometry.dispose();
			look.dispose();
		}
	};
}
