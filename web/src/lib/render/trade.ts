import {
	BufferGeometry,
	DynamicDrawUsage,
	Float32BufferAttribute,
	Group,
	InstancedBufferAttribute,
	InstancedBufferGeometry,
	Mesh,
	Uint32BufferAttribute
} from 'three';
import type { WorldDocument } from '#lib/data/contract.ts';
import type { History } from '#lib/data/history.ts';
import type { Camera } from './camera.ts';
import { material } from './easel.ts';
import { airLibrary, lightLibrary, placeLibrary, type Shared } from './space.ts';

/** Metres a pixel below which routes fade: there are ships and wagons to see. */
const NEAR = 60;
/** Travellers at a time at most, one for this many map units of way, and how many they go in a second. */
const [MOST, APART, SPEED] = [400, 45, 5];

type Point = [x: number, y: number];

/** Leaves out lanes that end at sea, where too little goes on to be drawn. */
export function landed(stretches: number[], sea: (cell: number) => boolean): number[] {
	for (;;) {
		const count = new Map<number, number>();
		for (const c of stretches) count.set(c, (count.get(c) ?? 0) + 1);
		const goesOn = (c: number) => !sea(c) || count.get(c)! > 1;
		const kept = stretches.filter((_, i) => goesOn(stretches[i & ~1]) && goesOn(stretches[i | 1]));
		if (kept.length === stretches.length) return kept;
		stretches = kept;
	}
}

/** Joins stretches [a, b, a, b, ...] into ways that run on as straight as they can: each a list of cells. */
export function ways(stretches: number[], at: (cell: number) => Point): number[][] {
	const near = new Map<number, Set<number>>();
	const meet = (a: number, b: number) => (near.get(a) ?? near.set(a, new Set()).get(a)!).add(b);
	for (let i = 0; i < stretches.length; i += 2) {
		meet(stretches[i], stretches[i + 1]);
		meet(stretches[i + 1], stretches[i]);
	}
	const onward = (from: number, here: number) => {
		const [[ax, ay], [bx, by]] = [at(from), at(here)];
		let [best, least] = [-1, 0.3]; // no sharper turn than this cosine
		for (const next of near.get(here)!) {
			const [cx, cy] = at(next);
			const straight =
				((bx - ax) * (cx - bx) + (by - ay) * (cy - by)) /
				(Math.hypot(bx - ax, by - ay) * Math.hypot(cx - bx, cy - by));
			if (straight > least) [best, least] = [next, straight];
		}
		return best;
	};
	const out: number[][] = [];
	const walk = (way: number[]) => {
		for (;;) {
			const next = onward(way[way.length - 2], way[way.length - 1]);
			if (next < 0) return way;
			near.get(next)!.delete(way[way.length - 1]);
			near.get(way[way.length - 1])!.delete(next);
			way.push(next);
		}
	};
	for (let i = 0; i < stretches.length; i += 2) {
		const [a, b] = [stretches[i], stretches[i + 1]];
		if (!near.get(a)!.delete(b)) continue;
		near.get(b)!.delete(a);
		out.push(walk(walk([a, b]).reverse()));
	}
	return out;
}

const roadVertex = /* glsl */ `
precision highp float;
in vec3 position;  // map metres, and the ground's height
in vec4 aWay;      // which way it runs, how far along it is, and whether it is at sea
in float aSide;
uniform vec2 uMiddle; // the point looked at, map metres
uniform float uWide;  // device pixels to a pixel
out vec2 vWay;
${placeLibrary}
void main() {
	vec2 at = position.xy - uMiddle;
	place(at, position.z);
	vWay = aWay.zw;
	vec2 side = vec2(-aWay.y, aWay.x) * aSide * 0.8 * uWide * vMpp;
	gl_Position = lifted(place(at + side, position.z), 4000.0 + 0.03 * uDist);
}
`;

const roadFragment = /* glsl */ `
precision highp float;
in vec2 vWay;
uniform float uMpp;
uniform float uWide;
out vec4 outColour;
${lightLibrary}
${airLibrary}
void main() {
	// Dashes about 7 pixels long at any zoom.
	float dash = exp2(floor(log2(14.0 * uMpp * uWide)));
	if (vWay.y > 0.5 && fract(vWay.x / dash) > 0.5) discard;
	vec3 c = mix(vec3(0.27, 0.18, 0.1), vec3(0.9, 0.95, 0.95), vWay.y);
	outColour = vec4(air(c, uMpp), 1.0) * mix(0.6, 0.5, vWay.y) * smoothstep(${NEAR}.0, ${2 * NEAR}.0, uMpp * uWide);
}
`;

const sailVertex = /* glsl */ `
precision highp float;
in vec2 aCorner;
in vec4 aAt;  // map metres, the ground's height, and whether it is at sea
in vec2 aGoes; // which way
uniform vec2 uMiddle;
uniform float uWide;
out vec2 vCorner;
flat out float vSea;
flat out float vPixel; // in halves of the card
${placeLibrary}
void main() {
	vec4 here = lifted(place(aAt.xy - uMiddle, aAt.z), 6000.0 + 0.04 * uDist);
	vec2 pixel = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) / here.w * uMpp * vAway * uWide;
	float ahead = (viewMatrix * vec4(aGoes.x, -aGoes.y, 0.0, 0.0)).x < 0.0 ? -1.0 : 1.0;
	vCorner = aCorner * vec2(ahead, 1.0);
	vSea = aAt.w;
	float size = mix(11.0, 6.0, smoothstep(400.0, 1200.0, uMpp * uWide));
	vPixel = 1.0 / size;
	gl_Position = here + vec4(aCorner * size * pixel * here.w, 0.0, 0.0);
}
`;

const sailFragment = /* glsl */ `
precision highp float;
in vec2 vCorner;
flat in float vSea;
flat in float vPixel;
uniform float uMpp;
uniform float uWide;
out vec4 outColour;
${lightLibrary}
${airLibrary}
void main() {
	vec2 p = vCorner;
	// How far outside each part p is, in halves of the card.
	float dark, pale;
	if (vSea > 0.5) {
		// A hull that rises to stem and stern, a mast, and a sail bellied by the wind.
		float keel = -0.55 + 0.5 * p.x * p.x;
		dark = max(max(keel - p.y, p.y - keel - 0.32), abs(p.x) - 0.75);
		float up = (p.y - 0.25) / 0.55, belly = 0.3 * (1.0 - up * up);
		dark = min(dark, max(abs(p.x + 0.12) - 0.05, abs(p.y - 0.25) - 0.65));
		pale = max(max(-0.12 - p.x, p.x - 0.18 - belly), abs(up) * 0.55 - 0.55);
	} else {
		// Two laden beasts, one behind the other.
		vec2 q = vec2(p.x - 0.45 * sign(p.x), p.y + 0.1);
		dark = min(length(q * vec2(1.0, 1.6)) - 0.28, max(abs(abs(q.x) - 0.16) - 0.06, abs(q.y + 0.3) - 0.22)); // body, legs
		dark = min(dark, length(q - vec2(0.33, 0.18)) - 0.12); // head
		pale = max(abs(q.x + 0.03) - 0.17, abs(q.y - 0.22) - 0.12);
	}
	float body = smoothstep(vPixel, 0.0, min(dark, pale)), rim = smoothstep(2.5 * vPixel, 0.5 * vPixel, min(dark, pale));
	vec3 c = pale < dark ? vec3(0.97, 0.92, 0.8) : vec3(0.2, 0.13, 0.08);
	c = mix(vSea > 0.5 ? vec3(0.1, 0.2, 0.28) : vec3(0.93, 0.88, 0.75), c, body);
	outColour = vec4(air(c, uMpp), 1.0) * max(body, 0.5 * rim) * smoothstep(${NEAR}.0, ${2 * NEAR}.0, uMpp * uWide);
}
`;

/** The trade routes of a year on the wide map, with ships and pack trains going their ways. */
export class Trade {
	readonly group = new Group();
	private readonly uniforms;
	private readonly roads;
	private readonly sails;
	private readonly geometry = new InstancedBufferGeometry();
	private readonly spots = new InstancedBufferAttribute(new Float32Array(4 * MOST), 4);
	private readonly goes = new InstancedBufferAttribute(new Float32Array(2 * MOST), 2);
	private shown = '';
	/** Each way's points: map metres, height and whether at sea; and how far along each is, map units. */
	private lines: { points: number[][]; along: number[] }[] = [];
	private travellers: { line: number; at: number; back: boolean }[] = [];

	constructor(
		private readonly world: WorldDocument,
		shared: Shared,
		dpr: number
	) {
		this.uniforms = { ...shared, uMiddle: { value: [0, 0] }, uWide: { value: dpr } };
		const over = {
			transparent: true,
			premultipliedAlpha: true,
			depthWrite: false,
			side: 2
		} as const;
		this.roads = new Mesh(
			new BufferGeometry(),
			material(roadVertex, roadFragment, this.uniforms, over)
		);
		this.geometry.setAttribute(
			'aCorner',
			new Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2)
		);
		this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
		for (const it of [this.spots, this.goes]) it.setUsage(DynamicDrawUsage);
		this.geometry.setAttribute('aAt', this.spots);
		this.geometry.setAttribute('aGoes', this.goes);
		this.sails = new Mesh(this.geometry, material(sailVertex, sailFragment, this.uniforms, over));
		[this.roads, this.sails].forEach((mesh, k) => {
			mesh.frustumCulled = false;
			mesh.renderOrder = 4 + k;
			this.group.add(mesh);
		});
	}

	/** Shows the routes in use in `year`. */
	tell({ doc }: History, year: number): void {
		const stretches: number[] = [];
		for (let i = 0; i < doc.routes.length; i += 5) {
			const [a, b, from, to] = doc.routes.slice(i, i + 4);
			if (from <= year && (year < to || to === doc.years)) stretches.push(a, b);
		}
		const key = stretches.join();
		if (key === this.shown) return;
		this.shown = key;
		const { mesh, map } = this.world;
		const metres = map.kilometresPerUnit * 1000;
		const at = (c: number): Point => [mesh.sites[2 * c], mesh.sites[2 * c + 1]];
		this.lines = ways(
			landed(stretches, (c) => mesh.water[c] > 0),
			at
		).map((way) => {
			// Rounded: each point drawn halfway to the middle of those beside it, then two more between any two.
			const rough = way.map((c, i) => {
				const [x, y] = at(c);
				const [[ax, ay], [bx, by]] = [
					at(way[Math.max(0, i - 1)]),
					at(way[Math.min(way.length - 1, i + 1)])
				];
				const inner = i && i < way.length - 1 ? 0.5 : 0;
				const height = Math.max(0, mesh.elevation[c] - map.seaLevel) * map.metresPerElevation;
				return [
					metres * (x + inner * ((ax + bx) / 2 - x)),
					metres * (y + inner * ((ay + by) / 2 - y)),
					height,
					mesh.water[c] ? 1 : 0
				];
			});
			const points = rough.flatMap((p, i) => {
				if (i === rough.length - 1) return [p];
				const [a, c, d] = [
					rough[Math.max(0, i - 1)],
					rough[i + 1],
					rough[Math.min(rough.length - 1, i + 2)]
				];
				return [0, 1 / 3, 2 / 3].map((t) =>
					p.map((_, k) =>
						k > 1
							? k === 3
								? Math.max(p[3], c[3]) // ashore only between two points ashore
								: p[k] + t * (c[k] - p[k])
							: p[k] +
								0.5 *
									t *
									(c[k] -
										a[k] +
										t *
											(2 * a[k] -
												5 * p[k] +
												4 * c[k] -
												d[k] +
												t * (3 * (p[k] - c[k]) + d[k] - a[k])))
					)
				);
			});
			let far = 0;
			const along = points.map(([x, y], i) => {
				if (i) far += Math.hypot(x - points[i - 1][0], y - points[i - 1][1]) / metres;
				return far;
			});
			return { points, along };
		});
		const [position, ways4, side, index] = [[], [], [], []] as number[][];
		for (const { points, along } of this.lines)
			points.forEach((p, i) => {
				const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
				const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
				const k = side.length;
				if (i) index.push(k - 2, k - 1, k, k - 1, k + 1, k);
				for (const s of [-1, 1]) {
					position.push(p[0], p[1], p[2]);
					ways4.push((b[0] - a[0]) / long, (b[1] - a[1]) / long, along[i] * metres, p[3]);
					side.push(s);
				}
			});
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
		geometry.setAttribute('aWay', new Float32BufferAttribute(ways4, 4));
		geometry.setAttribute('aSide', new Float32BufferAttribute(side, 1));
		geometry.setIndex(new Uint32BufferAttribute(index, 1));
		this.roads.geometry.dispose();
		this.roads.geometry = geometry;
		this.travellers = this.lines
			.flatMap(({ along }, line) => {
				const long = along[along.length - 1];
				return Array.from({ length: Math.round(long / APART + 0.3) }, (_, k) => ({
					line,
					at: ((k + ((line * 0.618) % 1)) * APART) % long,
					back: (k + line) % 2 === 1
				}));
			})
			.slice(0, MOST)
			.sort((a, b) => a.at - b.at);
	}

	/** Moves everyone on by `dt` seconds. */
	update(camera: Camera, dt: number): void {
		this.group.visible = camera.mpp > NEAR && this.lines.length > 0;
		if (!this.group.visible) return;
		this.uniforms.uMiddle.value = [
			camera.x * camera.metresPerUnit,
			camera.y * camera.metresPerUnit
		];
		this.travellers.forEach((one, i) => {
			const { points, along } = this.lines[one.line];
			const long = along[along.length - 1];
			// There and back again.
			one.at += (one.back ? -1 : 1) * SPEED * dt;
			if (one.at < 0 || one.at > long) {
				one.back = !one.back;
				one.at = Math.min(long, Math.max(0, one.at));
			}
			const k = Math.max(
				1,
				along.findIndex((far) => far >= one.at)
			);
			const [a, b] = [points[k - 1], points[k]];
			const t = (one.at - along[k - 1]) / (along[k] - along[k - 1] || 1);
			this.spots.setXYZW(
				i,
				a[0] + t * (b[0] - a[0]),
				a[1] + t * (b[1] - a[1]),
				a[2] + t * (b[2] - a[2]),
				a[3]
			);
			const way = one.back ? -1 : 1;
			this.goes.setXY(i, way * (b[0] - a[0]), way * (b[1] - a[1]));
		});
		// Fewer over the whole map, and fewer still where that is small, as on a phone.
		this.geometry.instanceCount = this.travellers.length * Math.min(1, (800 / camera.mpp) ** 1.5);
		this.spots.needsUpdate = this.goes.needsUpdate = true;
	}

	destroy(): void {
		for (const { geometry, material } of [this.roads, this.sails]) {
			geometry.dispose();
			material.dispose();
		}
	}
}
