import {
	BufferAttribute,
	BufferGeometry,
	Float32BufferAttribute,
	GLSL3,
	Group,
	Mesh,
	RawShaderMaterial
} from 'three';
import type { WorldDocument } from '#lib/data/contract.ts';
import type { History } from '#lib/data/history.ts';
import { HAMLET } from '#lib/data/legends.ts';
import { loadSpot } from '#lib/data/world.ts';
import type { Camera } from './camera.ts';
import { airLibrary, placeLibrary, type Shared } from './space.ts';
import { library, wrapped } from './water.ts';

/*
 * Lakes behind landslides (TIME-040, D-076). A hill comes down across a valley and the river drowns it; most such dams burst within
 * weeks, some hold for thousands of years. The water is a level sheet that the ground itself cuts off at the shore, the
 * dam a bank of rubble, which stays with a gap in it when the lake has gone.
 */

/** From this close the engine is asked for them, and they are drawn, metres a pixel. */
const [ASKED, SEEN] = [300, 200];
/** How many near the point looked at are drawn. */
const MOST = 2;
/** Years the rubble shows after the lake has gone. */
export const SCAR = 300;
/** How steeply the dam falls to either side, and metres of its crest that are level. */
const [FALL, CREST] = [0.6, 25];

/** From this age on a lake has silted up instead of bursting (HistoryMaker.Lakes.cs). */
const SILTED = 800;
/** The colour of a dam of rubble, and of lava. */
const [ROCK, BASALT] = [
	[0.45, 0.39, 0.31],
	[0.17, 0.155, 0.15]
];
/** Years drowned trees stand, and a drowned tower. */
const [SNAGS, RUINS] = [150, 700];

/** Years a lake takes to fill or to run out, silt to fill it from its shores, and the rubble to go. */
const [FILLS, SILTS, GOES] = [30, 400, 100];

const ease = (t: number) => {
	const u = Math.min(1, Math.max(0, t));
	return u * u * (3 - 2 * u);
};

/**
 * The lakes whose water or rubble shows in a year: how old the dam is, and as shares, how much of it stands, how wide it
 * has broken, how high the water is behind it, and how much of the lake silt has turned to meadow.
 */
export function dammed({ doc }: History, year: number) {
	return doc.lakes.flatMap(({ cell, from, to, lava }, number) => {
		const silts = to - from > SILTED;
		const since = to === doc.years ? 0 : year - to;
		if (year < from || (!silts && since >= SCAR)) return [];
		const gap = silts ? 0 : ease(since / FILLS);
		return {
			number,
			cell,
			lava,
			age: year - from,
			stands: ease((year - from + 5) / 10) * (silts ? 1 : 1 - ease(1 + (since - SCAR) / GOES)),
			gap,
			full: ease((Math.min(year, to) - from) / Math.min(FILLS, (to - from) / 2 + 1)) * (1 - gap),
			meadow: silts && to < doc.years ? ease(1 + since / SILTS) : 0
		};
	});
}

/** The engine's answer for a lake, unpacked (API /lakes/{number}). */
export function unpack(numbers: number[]) {
	const [x, y, level, foot, ax, ay, bx, by, pixel, ...stretches] = numbers;
	const squares: [column: number, row: number][] = [];
	for (let k = 0; k < stretches.length; k += 3)
		for (let i = stretches[k + 1]; i <= stretches[k + 2]; i++) squares.push([i, stretches[k]]);
	const [east, south] = [0, 1].map(
		(k) => squares.reduce((sum, at) => sum + (at[k] + 0.5) * pixel, 0) / squares.length
	);
	// Up the valley: across the dam, on the water's side.
	const long = Math.hypot(bx - ax, by - ay);
	const [ux, uy] = [(ay - by) / long, (bx - ax) / long];
	const side = Math.sign((east - x) * ux + (south - y) * uy);
	const radius = Math.max(
		...squares.map(([i, j]) => Math.hypot((i + 0.5) * pixel - east, (j + 0.5) * pixel - south))
	);
	return {
		x,
		y,
		level,
		foot,
		long,
		pixel,
		squares,
		up: [side * ux, side * uy],
		east,
		south,
		radius
	};
}
type Spot = ReturnType<typeof unpack>;

/** Squares of the sheet of water: the lake's and those around them, which reach under the banks, but none beyond the dam. */
export function sheet({ squares, pixel, x, y, up }: Spot): [number, number][] {
	const all = new Map<string, [number, number]>();
	for (const [i, j] of squares)
		for (let k = 0; k < 25; k++) {
			const at: [number, number] = [i + (k % 5) - 2, j + Math.floor(k / 5) - 2];
			if (((at[0] + 0.5) * pixel - x) * up[0] + ((at[1] + 0.5) * pixel - y) * up[1] > 0)
				all.set(at.join(), at);
		}
	return [...all.values()];
}

/** How deep the water is at the corners of the squares, metres, judged from how far off the shore is. */
function depths({ squares, level, foot }: Spot): (i: number, j: number) => number {
	const steps = new Map<string, number>();
	let left = squares.map((at) => at.join());
	for (let step = 1; left.length; step++) {
		for (const at of left) steps.set(at, step);
		const inside = new Set(left);
		left = left.filter((at) => {
			const [i, j] = at.split(',').map(Number);
			return [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1]
			].every(([a, b]) => inside.has(`${i + a},${j + b}`));
		});
	}
	return (i, j) => {
		const around = [
			[0, 0],
			[-1, 0],
			[0, -1],
			[-1, -1]
		];
		const mean = around.reduce((sum, [a, b]) => sum + (steps.get(`${i + a},${j + b}`) ?? 0), 0) / 4;
		return Math.min(level - foot, 6 * mean);
	};
}

const waterVertex = /* glsl */ `
precision highp float;
in vec3 position; // metres from the dam, and how deep the water is when it is full
uniform float uFull; // the share of that height it stands at
uniform vec4 uCorner; // the dam's middle from the point looked at, the water's height, and where the waves' pattern begins
uniform vec2 uWave;
out vec2 vAt;
out float vDeep;
${placeLibrary}
void main() {
	vAt = uWave + position.xy;
	vDeep = position.z * uFull;
	gl_Position = place(uCorner.xy + position.xy, uCorner.z);
}
`;

const waterFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vAt;
in float vDeep;
uniform float uMpp;
uniform float uMeadow; // how much of it silt has filled, from the shores inwards
out vec4 outColour;
${library}
${airLibrary}
float heave(vec2 p) {
	float h = 0.0, lambda = 32.0;
	for (int k = 0; k < 5; k++) {
		h += 0.011 * lambda * seenNoise(p + float(k) * 37.0 - WIND * uTime * (0.4 + 0.05 * lambda), lambda);
		lambda *= 0.5;
	}
	return h;
}
void main() {
	mpp = vMpp;
	view = normalize(vView);
	float e = max(0.25, mpp), h = heave(vAt), deep = max(vDeep, 0.0);
	vec3 n = normalize(vec3(h - heave(vAt + vec2(e, 0.0)), h - heave(vAt + vec2(0.0, e)), e));
	float grown = uMeadow > 0.0 ? smoothstep(-0.05, 0.05, 1.25 * uMeadow - 0.1 + exp(-deep / 15.0) - 1.0 + 0.1 * noiseAt(vAt, 64.0)) : 0.0;
	vec4 meadow = vec4(0.0);
	if (grown > 0.0) {
		// Reeds where it is still wet, sedge and grass around them.
		float wet = smoothstep(0.1, 0.5, noiseAt(vAt, 64.0) + 0.5 * noiseAt(vAt, 16.0) + 0.02 * deep - 0.3);
		vec3 c = mix(vec3(0.45, 0.49, 0.27), vec3(0.5, 0.47, 0.3), wet) * (0.95 + 0.3 * seenNoise(vAt, 16.0) + 0.3 * seenNoise(vAt, 4.0) + 0.25 * seenNoise(vAt, 1.0));
		meadow = vec4(air(shown(lit(c, daylight(SUN.z, 1.0, 1.0, 1.0), vec3(0.0)) * clouds(vAt)), uMpp), 0.88);
	}
	// Silt from the river clouds it; the drowned slopes show through at the edge.
	vec3 body = mix(vec3(0.09, 0.25, 0.26), vec3(0.42, 0.4, 0.28), exp(-deep / vec3(2.0, 3.5, 4.0)));
	vec3 colour = shadeWater(body, n, 0.003 + 0.002 * smoothstep(1.0, 10.0, mpp));
	outColour = mix(vec4(air(shown(colour * clouds(vAt)), uMpp), 1.0), meadow, grown);
}
`;

const postVertex = /* glsl */ `
precision highp float;
in vec3 position; // metres from the dam's middle, and above the water in the first year
in vec3 normal;
uniform vec4 uCorner;
uniform float uLasts; // years until the last of it has rotted or fallen
uniform float uFull; // how much of the water's height is there
out vec3 vNormal;
out float vUp;
${placeLibrary}
void main() {
	vNormal = normal;
	vUp = position.z * clamp(1.0 - uCorner.w / uLasts, 0.0, 1.0) * smoothstep(0.7, 1.0, uFull) - 0.5;
	gl_Position = place(uCorner.xy + position.xy, uCorner.z + vUp);
}
`;

const postFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec3 vNormal;
in float vUp;
uniform float uMpp;
uniform vec3 uTint;
out vec4 outColour;
${library}
${airLibrary}
void main() {
	vec3 n = normalize(vNormal), c = uTint * (0.75 + 0.25 * smoothstep(0.0, 1.0, vUp));
	outColour = vec4(air(shown(lit(c, daylight(dot(n, SUN), n.z, 1.0, 0.9), vec3(0.0))), uMpp), 0.88);
}
`;

const damVertex = /* glsl */ `
precision highp float;
in vec3 position; // metres from the dam's middle, and its height above the sea
in vec3 normal;
in vec3 aBroken; // the same once it has burst
in vec3 aBrokenNormal;
uniform float uGap; // how far it has
uniform float uSunk; // metres it lies lower than whole
uniform vec4 uCorner;
out vec3 vAt;
out vec3 vNormal;
${placeLibrary}
void main() {
	vAt = mix(position, aBroken, uGap);
	vNormal = mix(normal, aBrokenNormal, uGap);
	if (vNormal.z < 0.0) vNormal = -vNormal;
	gl_Position = place(uCorner.xy + vAt.xy, vAt.z - uSunk);
}
`;

const damFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec3 vAt;
in vec3 vNormal;
uniform vec4 uCorner; // w: years since it came down
uniform vec3 uRock;
uniform float uMpp;
out vec4 outColour;
${library}
${airLibrary}
// Things strewn over squares a unit wide, few of them large: the way to the nearest's middle, how far inside it this is, and a shade of its own.
vec4 strewn(vec2 p) {
	vec2 i = floor(p);
	vec4 best = vec4(0.0);
	for (int k = 0; k < 9; k++) {
		vec2 c = i + vec2(k % 3 - 1, k / 3 - 1), r = 0.5 + 0.5 * hash22(c), d = c + r - p;
		float inside = 1.0 - length(d) / mix(0.1, 0.75, r.x * r.y * r.y);
		if (inside > best.z) best = vec4(d, inside, r.x);
	}
	return best;
}
void main() {
	mpp = vMpp;
	view = normalize(vView);
	vec3 n = normalize(vNormal);
	vec3 c = uRock * (0.95 + 0.35 * seenNoise(vAt.xy, 32.0) + 0.4 * seenNoise(vAt.xy, 8.0) + 0.4 * seenNoise(vAt.xy, 2.0));
	// Grass and then trees take it back within a few lifetimes.
	float patchy = noiseAt(vAt.xy, 64.0) + 0.7 * noiseAt(vAt.xy, 16.0);
	float green = smoothstep(0.0, 0.25, uCorner.w / 400.0 - 0.45 - 0.5 * patchy), woods = smoothstep(0.0, 0.2, uCorner.w / 1500.0 - 0.6 - patchy);
	for (float size = 14.0; size > 1.0; size *= 0.4) {
		float drawn = smoothstep(2.5, 7.0, size / mpp) * (1.0 - green);
		if (drawn <= 0.0) break;
		vec4 b = strewn(vAt.xy / size + 0.3 * vec2(noiseAt(vAt.xy, 8.0), noiseAt(vAt.xy + 50.0, 8.0)) + 0.35 * vec2(noiseAt(vAt.xy, 4.0), noiseAt(vAt.xy + 50.0, 4.0)));
		float stone = smoothstep(0.0, 0.2, b.z) * drawn;
		n = normalize(n - vec3(1.1 * stone * b.xy, 0.0));
		c = mix(c, (1.1 * uRock + 0.05) * (0.65 + 0.6 * b.w), stone);
	}
	vec3 grass = vec3(0.42, 0.5, 0.26) * (0.95 + 0.35 * seenNoise(vAt.xy, 8.0) + 0.3 * seenNoise(vAt.xy, 2.0));
	vec3 trees = vec3(0.23, 0.33, 0.14) * (0.95 + 0.9 * seenNoise(vAt.xy, 8.0) + 0.9 * seenNoise(vAt.xy, 4.0) + 0.6 * seenNoise(vAt.xy, 2.0) + 0.3 * noiseAt(vAt.xy, 32.0));
	c = mix(c, mix(grass, trees, woods), green);
	c = lit(c, daylight(dot(n, SUN), n.z, 1.0, 0.9), vec3(0.0));
	outColour = vec4(air(shown(c * clouds(vAt.xy)), uMpp), 0.88);
}
`;

/** Posts with four sides and a flat top, as add takes them. */
function postMesh(posts: number[][]): [vertices: number[], index: number[]] {
	const [vertices, index] = [[] as number[], [] as number[]];
	const CORNERS = [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1]
	];
	for (const [x, y, half, high] of posts) {
		const quad = (corners: number[][]) => {
			const first = vertices.length / 3;
			for (const [a, b, up] of corners) vertices.push(x + half * a, y + half * b, up * high);
			index.push(first, first + 1, first + 2, first, first + 2, first + 3);
		};
		CORNERS.forEach((a, k) => {
			const b = CORNERS[(k + 1) % 4];
			quad([
				[...a, 0],
				[...b, 0],
				[...b, 1],
				[...a, 1]
			]);
		});
		quad(CORNERS.map((c) => [...c, 1]));
	}
	return [vertices, index];
}

export class Lakes {
	readonly group = new Group();
	private history?: History;
	/** The year asked for, and the one shown, which follows it. */
	private told = 0;
	private year = 0;
	private readonly spots = new Map<number, Spot | null>();
	private readonly drawn = new Map<
		number,
		{ meshes: Mesh<BufferGeometry, RawShaderMaterial>[]; uniforms: ReturnType<Lakes['uniforms']> }
	>();
	private asking = false;

	constructor(
		private readonly world: WorldDocument,
		private readonly shared: Shared
	) {}

	/** Shows them as they were in a `year` of `history`. */
	tell(history: History, year: number): void {
		if (history !== this.history || Math.abs(year - this.year) > 100) this.year = year;
		[this.history, this.told] = [history, year];
	}

	/** Places those near the point looked at for a frame, asks the engine where they lie once the ground is `settled`, and keeps trees out of them (uLakes, uDams). */
	update(camera: Camera, settled: boolean, seconds: number): void {
		if (!this.history) return;
		this.year += (this.told - this.year) * (1 - Math.exp(-3 * seconds));
		if (Math.abs(this.told - this.year) < 0.1) this.year = this.told;
		const { mesh, seed } = this.world;
		const metres = camera.metresPerUnit;
		const [lakes, dams] = [
			new Array<number>(4 * MOST).fill(0),
			new Array<number>(4 * MOST).fill(0)
		];
		[this.shared.uLakes.value, this.shared.uDams.value] = [lakes, dams];
		const reach = (1.5 * camera.distance) / metres + 8;
		const near = dammed(this.history, this.year)
			.map((lake) => ({
				...lake,
				far: Math.hypot(
					mesh.sites[2 * lake.cell] - camera.x,
					mesh.sites[2 * lake.cell + 1] - camera.y
				)
			}))
			.filter(({ far }) => far < reach && camera.mpp < ASKED)
			.sort((a, b) => a.far - b.far);
		const next = near.find(({ number }) => !this.spots.has(number));
		if (next && settled && !this.asking) {
			this.asking = true;
			void loadSpot(seed, `lakes/${next.number}`).then((spot) => {
				this.spots.set(next.number, spot.length ? unpack(spot) : null);
				this.asking = false;
			});
		}
		const wanted = new Set<number>();
		const shown = near.flatMap((lake) => {
			const spot = this.spots.get(lake.number);
			return spot && camera.mpp < SEEN ? [{ ...lake, spot }] : [];
		});
		shown
			.slice(0, MOST)
			.forEach(({ number, cell, age, stands, gap, full, meadow, lava, spot }, k) => {
				const [x, y] = [(spot.x - camera.x) * metres, (spot.y - camera.y) * metres];
				wanted.add(number);
				if (!this.drawn.has(number)) this.drawn.set(number, this.build(spot, number, cell, lava));
				const { meshes, uniforms } = this.drawn.get(number)!;
				const deep = spot.level - spot.foot;
				const down = (1 - full) * deep;
				uniforms.uCorner.value = [x, y, spot.level - down, age];
				uniforms.uFull.value = full;
				uniforms.uMeadow.value = meadow;
				uniforms.uGap.value = gap;
				uniforms.uSunk.value = (1 - stands) * (deep + 40);
				meshes.forEach((mesh, i) => (mesh.visible = !i || full > 0.01));
				if (full <= 0.01) return;
				const { east, south, radius } = spot;
				const middle = [(east - camera.x) * metres, (south - camera.y) * metres];
				lakes.splice(4 * k, 4, ...middle, radius * metres + 60, spot.level - down);
				dams.splice(4 * k, 4, x, y, ...spot.up);
			});
		for (const [key, { meshes }] of this.drawn)
			if (!wanted.has(key)) {
				for (const mesh of meshes) {
					mesh.geometry.dispose();
					mesh.material.dispose();
					this.group.remove(mesh);
				}
				this.drawn.delete(key);
			}
	}

	private uniforms(wave: number[]) {
		return {
			...this.shared,
			uCorner: { value: [0, 0, 0, 0] },
			uWave: { value: wave },
			uFull: { value: 0 },
			uMeadow: { value: 0 },
			uGap: { value: 0 },
			uSunk: { value: 0 },
			uRock: { value: ROCK }
		};
	}

	private build(spot: Spot, number: number, cell: number, lava: boolean) {
		const metres = 1000 * this.world.map.kilometresPerUnit;
		const uniforms = this.uniforms(wrapped(spot.x * metres, spot.y * metres));
		if (lava) uniforms.uRock.value = BASALT;
		const add = (
			vertices: number[],
			index: number[],
			vertexShader: string,
			fragmentShader: string,
			more = {}
		) => {
			const geometry = new BufferGeometry();
			geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
			geometry.setIndex(new BufferAttribute(new Uint32Array(index), 1));
			geometry.computeVertexNormals();
			const material = new RawShaderMaterial({
				glslVersion: GLSL3,
				vertexShader,
				fragmentShader,
				uniforms: { ...uniforms, ...more },
				side: 2
			});
			const mesh = new Mesh(geometry, material);
			mesh.frustumCulled = false;
			this.group.add(mesh);
			return mesh;
		};
		const [whole, broken] = [false, true].map((burst) =>
			add(...this.rubble(spot, burst, metres), damVertex, damFragment)
		);
		whole.geometry.setAttribute('aBroken', broken.geometry.getAttribute('position'));
		whole.geometry.setAttribute('aBrokenNormal', broken.geometry.getAttribute('normal'));
		this.group.remove(broken);
		const meshes = [whole, add(...this.water(spot, metres), waterVertex, waterFragment)];
		const { doc, first } = this.history!;
		const { from, homeless } = doc.lakes[number];
		const stand = (posts: number[][], lasts: number, tint: number[]) =>
			posts.length &&
			meshes.push(
				add(...postMesh(posts), postVertex, postFragment, {
					uLasts: { value: lasts },
					uTint: { value: tint }
				})
			);
		if (first.trees[cell] > 1e6) stand(this.drowned(spot, metres), SNAGS, [0.4, 0.36, 0.31]);
		// The tower of a village's temple.
		if (homeless >= HAMLET && this.history!.craftAt(cell, from) >= 3.5)
			stand(this.drowned(spot, metres, true), RUINS, [0.62, 0.58, 0.5]);
		return { meshes, uniforms };
	}

	private water(spot: Spot, metres: number): [vertices: number[], index: number[]] {
		const [vertices, index, seen] = [[] as number[], [] as number[], new Map<string, number>()];
		const deep = depths(spot);
		const corner = (i: number, j: number) => {
			const key = `${i},${j}`;
			if (!seen.has(key)) {
				seen.set(key, vertices.length / 3);
				vertices.push((i * spot.pixel - spot.x) * metres, (j * spot.pixel - spot.y) * metres);
				vertices.push(deep(i, j));
			}
			return seen.get(key)!;
		};
		for (const [i, j] of sheet(spot)) {
			const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
			index.push(a, b, c, b, d, c);
		}
		return [vertices, index];
	}

	/** Where what the water drowned still stands out of it: x, y (metres from the dam), half its breadth and its height above the water. Trees near the shore, or one tower a little further out. */
	private drowned(spot: Spot, metres: number, tower = false): number[][] {
		const deep = depths(spot);
		const at = (i: number, j: number) => [
			(i * spot.pixel - spot.x) * metres,
			(j * spot.pixel - spot.y) * metres
		];
		if (tower) {
			const [i, j] = spot.squares.reduce((a, b) =>
				Math.abs(deep(...b) - 14) < Math.abs(deep(...a) - 14) ? b : a
			);
			return [[...at(i, j), 2.6, 7]];
		}
		const random = (k: number) => {
			const n = Math.sin(k * 78.233 + spot.y) * 43758.5453;
			return n - Math.floor(n);
		};
		// The nearer the shore the more of them reach out of the water.
		const shallow = spot.squares.filter(([i, j]) => deep(i, j) < 24);
		return Array.from({ length: Math.min(6000, 15 * shallow.length) }, (_, k) => {
			const [i, j] = shallow[Math.floor(random(k) * shallow.length)];
			const [a, b] = [i + 3 * random(k + 0.2) - 1, j + 3 * random(k + 0.4) - 1];
			const out = 30 * random(k + 0.8) ** 2 - deep(Math.floor(a), Math.floor(b));
			return [...at(a, b), 0.18 + 0.2 * random(k + 0.6), Math.min(out, 14)];
		}).filter(([, , , out]) => out > 2);
	}

	/** A bank across the valley that falls off all round, higher on the side the hill came from, and with a gap where it has burst. */
	private rubble(
		spot: Spot,
		burst: boolean,
		metres: number
	): [vertices: number[], index: number[]] {
		const { level, foot, long, up } = spot;
		const [vertices, index] = [[] as number[], [] as number[]];
		const [LONG, WIDE] = [60, 30];
		const half = 0.5 * long * metres;
		const wide = CREST + (level - foot + 40) / FALL;
		const random = (k: number) => {
			const n = Math.sin(k * 78.233 + spot.x) * 43758.5453;
			return n - Math.floor(n);
		};
		for (let j = 0; j <= LONG; j++)
			for (let i = 0; i <= WIDE; i++) {
				const k = j * (WIDE + 1) + i;
				const [along, across] = [((2 * j) / LONG - 1) * (half + wide), ((2 * i) / WIDE - 1) * wide];
				const crest = level + 13 + (9 * along) / half;
				const gap = burst
					? (level - foot) * Math.max(0, 1.3 - Math.abs(along / half + 0.2) * 1.6)
					: 0;
				const off = Math.hypot(Math.max(0, Math.abs(along) - half), across);
				const b = across + 25 * Math.sin((5 * along) / half + spot.y);
				vertices.push(
					along * up[1] + b * up[0] + 8 * random(k + 0.3),
					-along * up[0] + b * up[1] + 8 * random(k + 0.6),
					// Steepest at its toe, so it meets the ground however fast that falls.
					crest -
						gap -
						Math.max(0, off - CREST) * FALL -
						(150 * Math.max(0, off / wide - 0.6) ** 2) / 0.16 +
						6 * (random(k) - 0.5)
				);
				if (i && j) index.push(k, k - 1, k - WIDE - 1, k - 1, k - WIDE - 2, k - WIDE - 1);
			}
		return [vertices, index];
	}

	destroy(): void {
		for (const { meshes } of this.drawn.values())
			for (const mesh of meshes) {
				mesh.geometry.dispose();
				mesh.material.dispose();
			}
	}
}
