import {
	ClampToEdgeWrapping,
	LinearFilter,
	LinearMipmapLinearFilter,
	RepeatWrapping,
	TextureLoader,
	WebGLArrayRenderTarget
} from 'three';
import { picture, type Easel } from './easel.ts';
import type { Shared } from './space.ts';
import colour from './scans/colour.webp';
import relief from './scans/relief.webp';
import boughs from './scans/boughs.webp';
import grass from './scans/grass.webp';

/*
 * Photo scans of real surfaces (D-102), twenty in one texture array, so a shader takes any of them without another texture to bind.
 * They hold only how a surface differs from its mean: the shaders say what colour it has here, and from afar it fades into that by itself.
 * tools/scans/pack.py makes the two pictures (that of a meadow is of scanned plants set out on 16 m, D-123), and boughs.cjs a third, of boughs of scanned trees (D-107): on the left how leaves tilt and how
 * light they are, on the right where there are any.
 */

/** Pixels across a scan. */
const SIZE = 256;

/** The pictures: which uniform each fills, how many scans it holds and how many of them lie side by side. */
const SHEETS = [
	['uScan', colour, 20, 4],
	['uRelief', relief, 20, 4],
	['uBoughs', boughs, 6, 1],
	['uGrass', grass, 6, 1]
] as const;

/** Places for the scans: every surface is even, and boughs are round, until `load` is called, which may be often, and they have come. */
export function scans(easel: Easel, shared: Shared) {
	const sheets = SHEETS.map(([name, url, count, across]) => {
		const cut = across === 1;
		const wrap = cut ? ClampToEdgeWrapping : RepeatWrapping;
		const target = new WebGLArrayRenderTarget(SIZE, SIZE, count, {
			...{ wrapS: wrap, wrapT: wrap },
			magFilter: LinearFilter, // array textures are blocky up close by default
			minFilter: LinearMipmapLinearFilter,
			generateMipmaps: true,
			anisotropy: cut ? 1 : 4, // what is cut out faces the eye
			depthBuffer: false
		});
		shared[name].value = target.texture;
		const copy = picture(
			/* glsl */ `
			precision highp float;
			uniform sampler2D uSheet;
			uniform vec2 uCell;
			uniform float uLoaded;
			in vec2 vUV;
			out vec4 outColour;
			vec3 read(vec2 at) { return texture(uSheet, (uCell + at) / vec2(${across}, ${count / across})).rgb; }
			void main() {
				outColour = vec4(vec3(0.5), ${cut ? 'step(length(vUV - 0.5), 0.35)' : '1.0'});
				if (uLoaded > 0.5) outColour = ${cut ? 'vec4(read(vec2(0.5 * vUV.x, 1.0 - vUV.y)), read(vec2(0.5 + 0.5 * vUV.x, 1.0 - vUV.y)).r)' : 'vec4(read(vUV), 1.0)'};
			}
			`,
			{ uSheet: { value: null }, uCell: { value: [0, 0] }, uLoaded: { value: 0 } }
		);
		const paint = () => {
			for (let slice = 0; slice < count; slice++) {
				copy.uniforms.uCell.value = [slice % across, Math.floor(slice / across)];
				easel.paint(copy, target, slice);
			}
		};
		paint();
		const load = async () => {
			const sheet = await new TextureLoader().loadAsync(url);
			[sheet.flipY, sheet.generateMipmaps] = [false, false];
			sheet.minFilter = sheet.magFilter;
			[copy.uniforms.uSheet.value, copy.uniforms.uLoaded.value] = [sheet, 1];
			paint();
			sheet.dispose();
			copy.dispose();
		};
		return { target, load };
	});
	let asked = false;
	return {
		load() {
			if (!asked) for (const { load } of sheets) void load();
			asked = true;
		},
		destroy: () => sheets.forEach(({ target }) => target.dispose())
	};
}

/** GLSL: a surface's colour as a share of its mean, and its relief: `at` in metres, x to the right and y up. */
export const scanLibrary = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uScan;
uniform sampler2DArray uRelief;
const int ASHLAR = 0, RUBBLE = 1, FIELDSTONE = 2, BRICK = 3, PLASTER = 4, PLANKS = 5, BARK = 6, REED = 7, SLATES = 8, TILES = 9, COBBLES = 10, CLIFF = 11, MEADOW = 12, PASTURE = 13, CRAG = 14, BOULDERS = 15, GRIT = 16, SHORE = 17, DRIFT = 18, EARTH = 19;
// Metres across; those of the ground a power of two, so that a whole number of them fits in PERIOD (water.ts).
const float WIDE[20] = float[20](2.6, 2.5, 2.4, 2.0, 2.4, 1.8, 1.0, 1.4, 3.0, 2.5, 2.0, 2.7, 16.0, 64.0, 64.0, 64.0, 16.0, 32.0, 64.0, 32.0);
vec3 scanAt(vec2 at, int which) { return vec3(at.x, -at.y, 0.0) / WIDE[which] + vec3(0.0, 0.0, float(which)); }
vec3 scanned(vec2 at, int which) { return 2.0 * texture(uScan, scanAt(at, which)).rgb; }
// How the surface tilts to the right and up, and how open to the sky it lies there.
vec3 reliefOf(vec2 at, int which) { return texture(uRelief, scanAt(at, which)).rgb * vec3(2.0, 2.0, 1.0) - vec3(1.0, 1.0, 0.0); }
`;

/** GLSL: scans laid over the ground. */
export const strewnLibrary = /* glsl */ `
${scanLibrary}
// Lays a scan over the ground at w (metres east and south), and adds what it changes, times 'share': to the colour, as a share of it, and to how the
// ground leans. Which piece of it lies where hangs on 'wander', noise a few pieces wide, so that it never shows its repeating; every other piece is mirrored
// about the diagonal, so that its rows cross.
void strew(vec2 w, int which, float wander, float share, inout vec3 tone, inout vec2 lean) {
	share = (share - 0.06) / 0.94;
	if (share < 0.02) return;
	float at = 7.0 * wander + 64.0, piece = floor(at), next = smoothstep(0.4, 0.6, at - piece);
	// How sharp to read it, told once: the same on both sides of where pieces meet, and seen aslant sharper than its length on the ground would have it.
	vec2 dx = dFdx(w), dy = dFdy(w);
	float a = dot(dx, dx), b = dot(dy, dy), level = log2(${SIZE}.0 / WIDE[which]) + 0.5 * log2(max(min(a, b), 0.2 * max(a, b)));
	for (float k = 0.0; k < 2.0; k++) {
		float weight = share * (k > 0.5 ? next : 1.0 - next);
		if (weight < 0.01) continue;
		bool over = mod(piece + k, 2.0) > 0.5;
		vec3 uv = vec3((over ? w.yx : w) / WIDE[which] + fract((piece + k) * vec2(0.7549, 0.5698)), float(which));
		vec3 rise = textureLod(uRelief, uv, level).rgb;
		tone += weight * (2.0 * textureLod(uScan, uv, level).rgb * (0.4 + 0.6 * rise.b / 0.9) - 1.0);
		vec2 tilt = vec2(2.0 * rise.r - 1.0, 1.0 - 2.0 * rise.g);
		lean += weight * (over ? tilt.yx : tilt);
	}
}
`;
