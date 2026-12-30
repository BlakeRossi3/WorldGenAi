import {
	LinearMipmapLinearFilter,
	RepeatWrapping,
	TextureLoader,
	WebGLArrayRenderTarget
} from 'three';
import { picture, type Easel } from './easel.ts';
import type { Shared } from './space.ts';
import colour from './scans/colour.webp';
import relief from './scans/relief.webp';

/*
 * Photo scans of real surfaces (D-102), sixteen in one texture array, so a shader takes any of them without another texture to bind.
 * They hold only how a surface differs from its mean: the shaders say what colour it has here, and from afar it fades into that by itself.
 * tools/scans/pack.py makes the two pictures.
 */

/** Pixels across a scan, how many there are, and how many lie side by side in the pictures. */
const [SIZE, COUNT, ACROSS] = [256, 16, 4];

/** Loads them into uScan and uRelief; until then every surface is even. Returns what frees them. */
export function loadScans(easel: Easel, shared: Shared): () => void {
	const targets = [colour, relief].map((url, k) => {
		const target = new WebGLArrayRenderTarget(SIZE, SIZE, COUNT, {
			wrapS: RepeatWrapping,
			wrapT: RepeatWrapping,
			minFilter: LinearMipmapLinearFilter,
			generateMipmaps: true,
			anisotropy: 4,
			depthBuffer: false
		});
		shared[k ? 'uRelief' : 'uScan'].value = target.texture;
		const copy = picture(
			/* glsl */ `
			precision highp float;
			uniform sampler2D uSheet;
			uniform vec2 uCell;
			uniform float uLoaded;
			in vec2 vUV;
			out vec4 outColour;
			void main() { outColour = uLoaded > 0.5 ? texture(uSheet, (uCell + vUV) / vec2(${ACROSS}, ${COUNT / ACROSS})) : vec4(vec3(0.5), 1.0); }
			`,
			{ uSheet: { value: null }, uCell: { value: [0, 0] }, uLoaded: { value: 0 } }
		);
		const paint = () => {
			for (let slice = 0; slice < COUNT; slice++) {
				copy.uniforms.uCell.value = [slice % ACROSS, Math.floor(slice / ACROSS)];
				easel.paint(copy, target, slice);
			}
		};
		paint();
		const loader = new TextureLoader();
		void loader.loadAsync(url).then((sheet) => {
			[sheet.flipY, sheet.generateMipmaps] = [false, false];
			sheet.minFilter = sheet.magFilter;
			[copy.uniforms.uSheet.value, copy.uniforms.uLoaded.value] = [sheet, 1];
			paint();
			sheet.dispose();
			copy.dispose();
		});
		return target;
	});
	return () => targets.forEach((target) => target.dispose());
}

/** GLSL: a surface's colour as a share of its mean, and its relief: `at` in metres, x to the right and y up. */
export const scanLibrary = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uScan;
uniform sampler2DArray uRelief;
const int ASHLAR = 0, RUBBLE = 1, FIELDSTONE = 2, BRICK = 3, PLASTER = 4, PLANKS = 5, BARK = 6, REED = 7, SLATES = 8, TILES = 9, COBBLES = 10, CLIFF = 11, SWARD = 12, DRY = 13, SOIL = 14, LEAVES = 15;
const float WIDE[16] = float[16](2.6, 2.5, 2.4, 2.0, 2.4, 1.8, 1.0, 1.4, 3.0, 2.5, 2.0, 2.7, 2.0, 2.0, 1.6, 2.3); // metres across
vec3 scanAt(vec2 at, int which) { return vec3(at.x, -at.y, 0.0) / WIDE[which] + vec3(0.0, 0.0, float(which)); }
vec3 scanned(vec2 at, int which) { return 2.0 * texture(uScan, scanAt(at, which)).rgb; }
// How the surface tilts to the right and up, and how open to the sky it lies there.
vec3 reliefOf(vec2 at, int which) { return texture(uRelief, scanAt(at, which)).rgb * vec3(2.0, 2.0, 1.0) - vec3(1.0, 1.0, 0.0); }
`;
