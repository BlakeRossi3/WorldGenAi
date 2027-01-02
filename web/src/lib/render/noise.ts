import { DataTexture, LinearFilter, RedFormat, RepeatWrapping } from 'three';

const CELLS = 16;
const TEXELS = 16;

// The shader's hash22 (water.ts): the slope of the noise at a corner of the lattice, east and south, -1 to 1.
const slope = (x: number, y: number) => {
	const fract = (v: number) => v - Math.floor(v);
	let [a, b, c] = [fract(x * 0.1031), fract(y * 0.103), fract(x * 0.0973)];
	const more = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
	[a, b, c] = [a + more, b + more, c + more];
	return [2 * fract((a + b) * c) - 1, 2 * fract((a + c) * b) - 1];
};

/**
 * Gradient noise that repeats every 16 waves, 16 texels to a wave, worked out once: every shader reads it (noiseAt in
 * water.ts), dozens of times a pixel, and a read costs a fraction of the sum (PERF-010).
 */
export function noiseTexture(): DataTexture {
	const size = CELLS * TEXELS;
	const data = new Uint8Array(size * size);
	const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
	const mix = (a: number, b: number, t: number) => a + (b - a) * t;
	for (let p = 0; p < data.length; p++) {
		const [x, y] = [(p % size) + 0.5, Math.floor(p / size) + 0.5].map((v) => v / TEXELS);
		const [i, j] = [Math.floor(x), Math.floor(y)];
		const corner = (a: number, b: number) => {
			const [east, south] = slope((i + a) % CELLS, (j + b) % CELLS);
			return east * (x - i - a) + south * (y - j - b);
		};
		const [u, v] = [ease(x - i), ease(y - j)];
		data[p] =
			127.5 + 150 * mix(mix(corner(0, 0), corner(1, 0), u), mix(corner(0, 1), corner(1, 1), u), v);
	}
	const texture = new DataTexture(data, size, size, RedFormat);
	texture.magFilter = texture.minFilter = LinearFilter;
	texture.wrapS = texture.wrapT = RepeatWrapping;
	texture.needsUpdate = true;
	return texture;
}
