import {
	ConstantAlphaFactor,
	CustomBlending,
	DataTexture,
	FloatType,
	HalfFloatType,
	NearestFilter,
	LinearFilter,
	LinearMipmapLinearFilter,
	OneMinusConstantAlphaFactor,
	RGBAFormat,
	WebGLRenderTarget
} from 'three';
import type { WorldDocument } from '#lib/data/contract.ts';
import type { History, Moment } from '#lib/data/history.ts';
import { neighbours } from './cells.ts';
import { picture, type Easel } from './easel.ts';
import { REALMS } from './palette.ts';
import { burnt, SCARS, traces } from './past.ts';
import { VILLAGES } from './ground.ts';
import type { Square } from './prepare.ts';

/** Cells to a row of the texture that says what goes on in each. */
const ROW = 128;
/** Seconds in which borders move. */
const MELTS = 0.8;

/** Which cell each map unit lies in: its nearest site, found by walking from the unit before it, neighbour by neighbour. */
export function cellMap({ map, mesh }: Pick<WorldDocument, 'map' | 'mesh'>): Uint16Array {
	const near = neighbours(mesh);
	const out = new Uint16Array(map.width * map.height);
	let row = 0;
	for (let y = 0; y < map.height; y++) {
		let cell = row;
		for (let x = 0; x < map.width; x++) {
			const away = (c: number) =>
				(mesh.sites[2 * c] - x - 0.5) ** 2 + (mesh.sites[2 * c + 1] - y - 0.5) ** 2;
			let least = away(cell);
			for (let moved = true; moved;) {
				moved = false;
				for (const c of near[cell]) {
					const d = away(c);
					if (d < least) [cell, least, moved] = [c, d, true];
				}
			}
			out[y * map.width + x] = cell;
			if (!x) row = cell;
		}
	}
	return out;
}

/**
 * Whose land it is, and which woods are gone, as a picture laid over the ground: painted anew only when the year changes, so
 * it costs a frame one look. Borders wander a little, and lie where the lands' shares of the ground around are equal.
 */
export class Realms {
	readonly texture = new WebGLRenderTarget(1600, 1000, {
		depthBuffer: false,
		generateMipmaps: true,
		magFilter: LinearFilter,
		minFilter: LinearMipmapLinearFilter,
		anisotropy: 4
	});
	/** The picture of the year asked for, which the one shown turns into. */
	private readonly next = new WebGLRenderTarget(1600, 1000, { depthBuffer: false });
	private readonly melt = Object.assign(
		picture(meltFragment, { uNext: { value: this.next.texture } }),
		{
			blending: CustomBlending,
			blendSrc: ConstantAlphaFactor,
			blendDst: OneMinusConstantAlphaFactor
		}
	);
	/** Seconds until it has, and since it last changed. */
	private left = 0;
	private passed = 0;
	/** What this year, that 40 years before and that 120 years before made of the land close up (past.ts); the last with the share of the houses burnt in place of the woods. */
	readonly past = new WebGLRenderTarget(400, 250, {
		count: 3,
		depthBuffer: false,
		type: HalfFloatType,
		magFilter: LinearFilter,
		minFilter: LinearFilter
	});
	/** Which cell each map unit lies in. */
	readonly cells: Uint16Array;
	/** Counts the moments shown. */
	shown = 0;
	private readonly traces: DataTexture[];
	private readonly soil;
	private readonly where: DataTexture;
	private readonly state: DataTexture;
	private readonly brush;

	constructor(
		private readonly world: WorldDocument,
		private readonly easel: Easel
	) {
		const { width, height } = world.map;
		this.cells = cellMap(world);
		const pixels = new Uint8Array(4 * width * height);
		this.cells.forEach((c, i) =>
			pixels.set([c & 255, c >> 8, world.mesh.water[c] ? 0 : 255], 4 * i)
		);
		const texture = (
			data: Uint8Array<ArrayBuffer> | Float32Array<ArrayBuffer>,
			w: number,
			h: number
		) => {
			const t = new DataTexture(
				data,
				w,
				h,
				RGBAFormat,
				data instanceof Float32Array ? FloatType : undefined
			);
			t.minFilter = t.magFilter = NearestFilter;
			t.needsUpdate = true;
			return t;
		};
		this.where = texture(pixels, width, height);
		const rows = Math.ceil(world.mesh.cellCount / ROW);
		this.state = texture(new Uint8Array(4 * ROW * rows), ROW, rows);
		this.traces = [0, 1, 2].map(() => texture(new Float32Array(4 * ROW * rows), ROW, rows));
		this.soil = picture(pastFragment, {
			uWhere: { value: this.where },
			uNow: { value: this.traces[0] },
			uThen: { value: this.traces[1] },
			uOnce: { value: this.traces[2] },
			uSize: { value: [width, height] }
		});
		this.brush = picture(fragment, {
			uWhere: { value: this.where },
			uState: { value: this.state },
			uSize: { value: [width, height] },
			uRealms: { value: REALMS.flatMap((c) => [16, 8, 0].map((s) => ((c >> s) & 255) / 255)) }
		});
	}

	/** How much of a town is built at a spot in the year shown, as uPast has it. */
	town(x: number, y: number): number {
		const { map, mesh } = this.world;
		let [sum, land] = [0, 0];
		for (let k = 0; k < 25; k++) {
			const [e, s] = [(k % 5) - 2, Math.floor(k / 5) - 2];
			const i = Math.min(map.width - 1, Math.max(0, Math.floor(x + 2.5 * e)));
			const j = Math.min(map.height - 1, Math.max(0, Math.floor(y + 2.5 * s)));
			const cell = this.cells[j * map.width + i];
			const share = mesh.water[cell] ? 0 : 1 / (1 + e * e + s * s);
			sum += share * (this.traces[0].image.data as Float32Array)[4 * cell + 3];
			land += share;
		}
		return land && sum / land;
	}

	/** Shows `now`, a moment of `history`. */
	show(history: History, now: Moment): void {
		const { first } = history;
		const [before, once] = [SCARS, 3 * SCARS].map((ago) => history.at(Math.max(0, now.year - ago)));
		[now, before, once].forEach((moment, k) => {
			(this.traces[k].image.data as Float32Array).set(traces(moment, history));
			this.traces[k].needsUpdate = true;
		});
		burnt(history, now, before).forEach((share, c) => {
			(this.traces[2].image.data as Float32Array)[4 * c + 2] = share;
		});
		this.easel.paint(this.soil, this.past);
		this.shown++;
		const data = this.state.image.data as Uint8Array;
		now.realm.forEach((realm, c) => {
			// Bare where dense woods stood shows most.
			const gone = Math.max(0, first.trees[c] - now.trees[c]) / 5.7e6;
			data.set(
				[(realm + 1) & 255, (realm + 1) >> 8, 255 * Math.min(1, gone), history.hues[realm] ?? 0],
				4 * c
			);
		});
		this.state.needsUpdate = true;
		this.easel.paint(this.brush, this.next);
		this.left = this.shown > 1 ? MELTS : 0.01;
	}

	/** Lets borders melt into those of the year asked for. */
	update(seconds: number): void {
		if (!this.left) return;
		this.passed += seconds;
		if (this.passed < 0.05 && this.passed < this.left) return; // more often than that nobody sees
		this.melt.blendAlpha = Math.min(1, this.passed / this.left);
		this.left = Math.max(0, this.left - this.passed);
		this.passed = 0;
		this.easel.paint(this.melt, this.texture);
	}

	/** What the year has made of a tile, in steps so small that its picture need only be painted anew when this changes. */
	look([z, x, y]: Square): string {
		if (!this.shown || z < VILLAGES) return String(!this.shown);
		const { width, height } = this.world.map;
		const size = width / 2 ** z;
		const state = this.traces[0].image.data as Float32Array;
		let out = '';
		for (let k = 0; k < 9; k++) {
			const [i, j] = [(x + (k % 3) / 2) * size, (y + Math.floor(k / 3) / 2) * size].map(Math.floor);
			const cell = this.cells[Math.min(height - 1, j) * width + Math.min(width - 1, i)];
			for (let n = 0; n < 4; n++) out += String.fromCharCode(32 + 40 * state[4 * cell + n]);
		}
		return out;
	}

	destroy(): void {
		const { texture, next, melt, past, where, state, brush, soil } = this;
		for (const it of [texture, next, melt, past, where, state, brush, soil, ...this.traces])
			it.dispose();
	}
}

const meltFragment = /* glsl */ `
precision highp float;
in vec2 vUV;
out vec4 outColour;
uniform sampler2D uNext;
void main() { outColour = texture(uNext, vUV); }
`;

const fragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
out vec4 outColour; // multiplied by its own strength
uniform sampler2D uWhere; // the cell each map unit lies in, and whether it is land
uniform sampler2D uState; // of each cell: its realm plus one, how much of its woods is gone, and the realm's colour
uniform vec2 uSize;
uniform vec3 uRealms[${REALMS.length}];
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
float noise(vec2 p) {
	vec2 i = floor(p), f = p - i;
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y) - 0.5;
}
void main() {
	vec2 at = vUV * uSize, wander = vec2(noise(at / 5.0) + 0.5 * noise(at / 2.0), noise(at / 5.0 + 40.0) + 0.5 * noise(at / 2.0 + 40.0));
	vec2 p = at + 4.0 * wander - 0.5, i = floor(p), f = p - i;
	int ids[16], hues[16];
	float shares[16];
	float land = 0.0, gone = 0.0;
	for (int k = 0; k < 16; k++) {
		vec2 step = vec2(k % 4, k / 4) - 1.0;
		vec4 here = texelFetch(uWhere, ivec2(clamp(i + step, vec2(0.0), uSize - 1.0)), 0) * 255.0;
		int cell = int(here.r + 256.0 * here.g + 0.5);
		vec4 state = texelFetch(uState, ivec2(cell % ${ROW}, cell / ${ROW}), 0) * 255.0;
		ids[k] = int(state.r + 256.0 * state.g + 0.5);
		hues[k] = int(state.a + 0.5);
		vec2 away = step - f;
		shares[k] = here.b > 0.0 ? max(0.0, 1.0 - dot(away, away) / 4.0) : 0.0;
		land += shares[k];
		gone += shares[k] * state.b / 255.0;
	}
	if (land <= 0.0) { outColour = vec4(0.0); return; }
	int mine = 0, hue = 0;
	float most = 0.0;
	for (int m = 0; m < 4; m++) { // it is one of the four nearest
		int k = 5 + m % 2 + 4 * (m / 2);
		float share = 0.0;
		for (int j = 0; j < 16; j++) if (ids[j] == ids[k]) share += shares[j];
		if (share > most) { most = share; mine = ids[k]; hue = hues[k]; }
	}
	// Fields and pasture where woods stood, then the realm over them.
	float bare = 0.75 * smoothstep(0.05, 0.9, gone / land);
	vec4 c = vec4(0.69, 0.64, 0.4, 1.0) * bare;
	if (mine > 0) {
		float edge = 1.0 - smoothstep(0.55, 0.95, most / land);
		vec3 colour = uRealms[hue] * mix(1.0, 0.45, edge);
		float a = mix(0.42, 0.95, edge);
		c = vec4(colour, 1.0) * a + c * (1.0 - a);
	}
	outColour = c;
}
`;

const pastFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
layout(location = 0) out vec4 outNow;
layout(location = 1) out vec4 outThen;
layout(location = 2) out vec4 outOnce;
uniform sampler2D uWhere;
uniform sampler2D uNow; // of each cell: past.ts traces
uniform sampler2D uThen;
uniform sampler2D uOnce;
uniform vec2 uSize;
void main() {
	// Cells run into each other over some 15 km; the sea has no say.
	outNow = outThen = outOnce = vec4(0.0);
	float land = 0.0;
	for (int k = 0; k < 25; k++) {
		vec2 step = vec2(k % 5, k / 5) - 2.0;
		vec4 here = texelFetch(uWhere, ivec2(clamp(vUV * uSize + 2.5 * step, vec2(0.0), uSize - 1.0)), 0) * 255.0;
		int cell = int(here.r + 256.0 * here.g + 0.5);
		float share = here.b > 0.0 ? 1.0 / (1.0 + dot(step, step)) : 1e-6;
		ivec2 at = ivec2(cell % ${ROW}, cell / ${ROW});
		outNow += share * texelFetch(uNow, at, 0);
		outThen += share * texelFetch(uThen, at, 0);
		outOnce += share * texelFetch(uOnce, at, 0);
		land += share;
	}
	outNow /= land;
	outThen /= land;
	outOnce /= land;
}
`;
