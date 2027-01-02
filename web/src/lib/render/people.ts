import {
	BufferGeometry,
	DataTexture,
	Float32BufferAttribute,
	ImageBitmapLoader,
	Texture
} from 'three';
import bodiesUrl from './people/bodies.bin?url';
import facesUrl from './people/faces.webp';

/*
 * What people, beasts and their things are made of (D-108, D-121). From afar every part is a tube. Close by, people have bodies and
 * faces after MakeHuman's, which tools/people makes smaller and dresses: one mesh, with the place of each corner on a man and on a woman.
 */

/** Corners: where they are on a man and on a woman; for both which way they face and the part they are of; and the triangles between them. */
type Shape = Record<'man' | 'woman' | 'manFaces' | 'womanFaces' | 'index', number[]>;

/** A ring of a limb: how far ahead and up its middle is, and half its thickness from front to back and from side to side. */
type Ring = [ahead: number, up: number, deep: number, wide: number];

/** A person of 1.77 m and a beast, in lengths and heights of its kind: each part as rings from one end to the other, and how far to the left it is. */
const parts: [rings: Ring[], left?: number][] = (() => {
	const leg: Ring[] = [
		[0, 0.96, 0.085, 0.08],
		[0.015, 0.68, 0.075, 0.07],
		[0.005, 0.47, 0.052, 0.05],
		[-0.02, 0.31, 0.055, 0.05],
		[0.01, 0.08, 0.042, 0.038],
		[0.16, 0.03, 0.03, 0.04]
	];
	const arm: Ring[] = [
		[0, 1.44, 0.035, 0.04],
		[0, 1.36, 0.066, 0.064],
		[-0.01, 1.14, 0.056, 0.052],
		[0.01, 0.94, 0.054, 0.05],
		[0.02, 0.87, 0.028, 0.022],
		[0.03, 0.78, 0.022, 0.014]
	];
	const fore: Ring[] = [
		[0.24, 0.7, 0.05, 0.035],
		[0.25, 0.5, 0.034, 0.028],
		[0.25, 0.36, 0.022, 0.022],
		[0.25, 0.2, 0.016, 0.016],
		[0.255, 0.07, 0.018, 0.018],
		[0.27, 0, 0.026, 0.024]
	];
	const hind: Ring[] = [
		[-0.25, 0.8, 0.09, 0.05],
		[-0.23, 0.55, 0.066, 0.042],
		[-0.285, 0.38, 0.03, 0.026],
		[-0.31, 0.24, 0.018, 0.018],
		[-0.29, 0.08, 0.018, 0.018],
		[-0.275, 0, 0.026, 0.024]
	];
	return [
		[
			[
				[0, 0.92, 0.12, 0.162],
				[0, 1.03, 0.108, 0.15],
				[0.005, 1.2, 0.125, 0.18],
				[0, 1.35, 0.12, 0.205],
				[-0.01, 1.435, 0.085, 0.165],
				[0, 1.52, 0.05, 0.05]
			]
		],
		[
			[
				[0.01, 1.47, 0.045, 0.045],
				[0.02, 1.55, 0.065, 0.055],
				[0.015, 1.62, 0.09, 0.07],
				[0.005, 1.69, 0.095, 0.075],
				[0, 1.74, 0.075, 0.062],
				[0, 1.77, 0.03, 0.03]
			]
		],
		[leg, 0.09],
		[leg, -0.09],
		[arm, 0.2],
		[arm, -0.2],
		[
			[
				[0.01, 1.07, 0.112, 0.134],
				[0.005, 0.97, 0.122, 0.168],
				[0, 0.85, 0.14, 0.196],
				[0, 0.72, 0.16, 0.208],
				[0, 0.6, 0.183, 0.22],
				[0, 0.5, 0.2, 0.234]
			]
		],
		[
			[
				[-0.045, 1.5, 0.05, 0.065],
				[-0.035, 1.58, 0.075, 0.08],
				[-0.022, 1.66, 0.094, 0.086],
				[-0.01, 1.73, 0.1, 0.082],
				[-0.005, 1.78, 0.07, 0.06],
				[0, 1.795, 0.02, 0.02]
			]
		],
		[
			[
				[-0.035, 1.49, 0.07, 0.1],
				[-0.045, 1.42, 0.115, 0.2],
				[-0.09, 1.15, 0.1, 0.23],
				[-0.12, 0.9, 0.08, 0.24],
				[-0.15, 0.65, 0.08, 0.26],
				[-0.18, 0.42, 0.08, 0.28]
			]
		],
		[
			[
				[-0.38, 0.8, 0.05, 0.03],
				[-0.32, 0.81, 0.16, 0.1],
				[-0.15, 0.78, 0.19, 0.122],
				[0.05, 0.75, 0.205, 0.125],
				[0.23, 0.78, 0.2, 0.105],
				[0.35, 0.82, 0.08, 0.05]
			]
		],
		[
			[
				[0.2, 0.84, 0.11, 0.07],
				[0.34, 1.01, 0.075, 0.042],
				[0.45, 1.17, 0.055, 0.036],
				[0.55, 1.13, 0.07, 0.042],
				[0.65, 1, 0.045, 0.03],
				[0.7, 0.92, 0.028, 0.024]
			]
		],
		[fore, 0.07],
		[fore, -0.07],
		[hind, 0.075],
		[hind, -0.075],
		[
			[
				[-0.36, 0.88, 0.02, 0.014],
				[-0.4, 0.84, 0.02, 0.015],
				[-0.42, 0.72, 0.02, 0.016],
				[-0.42, 0.6, 0.022, 0.018],
				[-0.42, 0.48, 0.02, 0.016],
				[-0.42, 0.4, 0.008, 0.008]
			]
		]
	];
})();

/** The ring at `r` of a part, on the smooth line through those around it. */
function ringAt(all: Ring[], r: number): Ring {
	const k = Math.min(4, Math.max(0, Math.floor(r)));
	const t = Math.min(5, Math.max(0, r)) - k;
	const [a, b, c, d] = [k - 1, k, k + 1, k + 2].map((i) => all[Math.min(5, Math.max(0, i))]);
	return b.map(
		(v, i) =>
			v +
			(t / 2) *
				(c[i] -
					a[i] +
					t * (2 * a[i] - 5 * v + 4 * c[i] - d[i] + t * (3 * (v - c[i]) + d[i] - a[i])))
	) as Ring;
}

/** Everyone and everything, each part of so many sides and with these of its rings; or, if `dressed`, without people but for their skirts and cloaks, which are finer. */
function bodies(sides: number, rings: number[], dressed = false): Shape {
	const position: number[] = [];
	const normal: number[] = [];
	const index: number[] = [];
	const last = rings.length - 1;
	/** The turns of the corners of a part's ring k, tied to those of the ring before. */
	const ring = (k: number, round = sides) => {
		for (let s = 0; s < round && k; s++) {
			const [here, next] = [position.length / 3 + s, position.length / 3 + ((s + 1) % round)];
			index.push(here - round, next - round, here, next - round, next, here);
		}
		return Array.from(
			{ length: round },
			(_, s) => ((s + (round < 5 ? 0.5 : 0)) / round) * 2 * Math.PI
		);
	};
	parts.forEach(([all, left = 0], part) => {
		const cloth = dressed && (part === 6 || part === 8);
		if (dressed && part < 9 && !cloth) return;
		(cloth ? Array.from({ length: 11 }, (_, k) => k / 2) : rings).forEach((r, k) => {
			const turns = ring(k, cloth ? 12 : all[2][2] < 0.08 ? (sides >> 1) + 1 : sides); // legs, arms and tails are slim
			const [ahead, up, deep, wide] = ringAt(all, r);
			const [from, to] = [ringAt(all, r - 1), ringAt(all, r + 1)];
			// Along the limb, and away from it to the front.
			const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
			const [x, z] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
			const widens = (to[2] + to[3] - from[2] - from[3]) / 2 / long;
			for (const a of turns) {
				const [c, s] = [Math.cos(a), Math.sin(a)];
				position.push(ahead + z * deep * c, left + wide * s, up - x * deep * c);
				const size = Math.hypot(c / deep, s / wide);
				const [out, side] = [c / deep / size, s / wide / size];
				const n = [z * out - widens * x, side, -x * out - widens * z];
				normal.push(...n.map((v) => v / Math.hypot(...n)), part);
			}
		});
	});
	// Horns or ears, from the tip of one to that of the other; then four things with corners, whose normals say where they are on a wheel.
	rings.forEach((_, k) => {
		const turns = ring(k, 4);
		const t = (2 * k) / last - 1;
		for (const a of turns) {
			const thick = 0.022 * (1.15 - Math.abs(t));
			position.push(thick * Math.cos(a), t, 1.4 * thick * Math.sin(a));
			normal.push(Math.cos(a), 0, Math.sin(a), parts.length);
		}
	});
	const long = Math.max(4, rings.length);
	for (let thing = 1; thing < 5; thing++)
		for (let k = 0; k < long; k++)
			for (const a of ring(k, Math.max(4, sides))) {
				const [c, s] = [Math.cos(a), Math.sin(a)];
				const square = k % (long - 1) ? 1 / Math.max(Math.abs(c), Math.abs(s)) : 0;
				position.push(
					c * square,
					s * square,
					Math.min(1, Math.max(-1, (2 * (k - 1)) / (long - 3) - 1))
				);
				normal.push(c, s, 0, parts.length + thing);
			}
	return { man: position, woman: position, manFaces: normal, womanFaces: normal, index };
}

/** A shape as the graphics card takes it. */
const solid = ({ man, woman, manFaces, womanFaces, index }: Shape) =>
	new BufferGeometry()
		.setAttribute('aMan', new Float32BufferAttribute(man, 3))
		.setAttribute('aWoman', new Float32BufferAttribute(woman, 3))
		.setAttribute('aManFaces', new Float32BufferAttribute(manFaces, 4))
		.setAttribute('aWomanFaces', new Float32BufferAttribute(womanFaces, 4))
		.setIndex(index);

const plain = solid(bodies(8, [0, 1, 2, 3, 4, 5]));
/** Bodies right before the eye, near by, further off, and far off. The first two are plain until `load` has brought what people look like. */
export const SHAPES = [plain, plain, solid(bodies(4, [0, 1, 4, 5])), solid(bodies(3, [0, 2, 5]))];

/** Eight faces as seen from the front, each half its colour as a share of the skin's: four men's over four women's, the last of each old. */
const grey = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
grey.needsUpdate = true;
export const faces: { value: Texture } = { value: grey };

let asked = false;
/** Fetches the bodies and faces, once. */
export async function load() {
	if (asked) return;
	asked = true;
	const [file, sheet] = await Promise.all([
		fetch(bodiesUrl).then((r) => r.arrayBuffer()),
		new ImageBitmapLoader()
			.setOptions({ colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
			.loadAsync(facesUrl)
	]);
	const counts = new Uint32Array(file, 0, 4);
	let at = 16;
	for (const k of [0, 1]) {
		const [corners, ends] = [counts[2 * k], counts[2 * k + 1]];
		const places = new Int16Array(file, at, 6 * corners);
		const faces = new Int8Array(file, at + 12 * corners, 8 * corners);
		const ours = new Uint16Array(file, at + 20 * corners, ends);
		at += 20 * corners + 2 * ends;
		const { man, woman, manFaces, womanFaces, index } = bodies(8, [0, 1, 2, 3, 4, 5], true);
		const shape: Shape = {
			man: [...man],
			woman: [...woman],
			manFaces: [...manFaces],
			womanFaces: [...womanFaces],
			index
		};
		for (const end of ours) shape.index.push(man.length / 3 + end);
		for (let c = 0; c < corners; c++) {
			const part = faces[8 * c + 6];
			for (let i = 0; i < 3; i++) {
				shape.man.push(places[6 * c + i] / 16000);
				shape.woman.push(places[6 * c + 3 + i] / 16000);
			}
			shape.manFaces.push(...[0, 1, 2].map((i) => faces[8 * c + i] / 127), part);
			shape.womanFaces.push(...[3, 4, 5].map((i) => faces[8 * c + i] / 127), part);
		}
		SHAPES[k] = solid(shape);
	}
	faces.value = new Texture(sheet);
	faces.value.generateMipmaps = true;
	faces.value.needsUpdate = true;
}
