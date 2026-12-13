import { describe, expect, it } from 'vitest';
import type { CellMesh } from '#lib/data/contract.ts';
import { washColours } from './biomes.ts';
import { atlas } from './palette.ts';

// Three unit squares in a row: A temperate forest, B grassland, C sea (vertices 0-3 on top, 4-7 below).
const mesh = {
	cellCount: 3,
	sites: [0.5, 0.5, 1.5, 0.5, 2.5, 0.5],
	vertexCount: 8,
	vertices: [0, 0, 1, 0, 2, 0, 3, 0, 0, 1, 1, 1, 2, 1, 3, 1],
	cellOffsets: [0, 4, 8, 12],
	cellVertices: [0, 1, 5, 4, 1, 2, 6, 5, 2, 3, 7, 6],
	water: [0, 0, 1],
	landform: [1, 1, 0],
	biome: [5, 7, 0]
} as CellMesh;

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255].map((v) => v / 255);

describe('washColours', () => {
	const { site, vertex } = washColours(mesh);
	const at = (array: Float32Array, i: number) => [...array.subarray(i * 3, i * 3 + 3)];

	it('gives land sites their tint and blends shared corners between the land cells meeting there', () => {
		const [forest, grass] = [rgb(atlas.biome[5]), rgb(atlas.biome[7])];
		at(site, 0).forEach((c, k) => expect(c).toBeCloseTo(forest[k]));
		at(vertex, 1).forEach((c, k) => expect(c).toBeCloseTo((forest[k] + grass[k]) / 2));
		// A corner on the shore keeps the land's colour; one at sea is parchment.
		at(vertex, 2).forEach((c, k) => expect(c).toBeCloseTo(grass[k]));
		at(vertex, 3).forEach((c, k) => expect(c).toBeCloseTo(rgb(atlas.parchment)[k]));
	});

	it('colours a water site as the mean of its corners, so the wash runs on under a bulging shore', () => {
		const corners = [2, 3, 7, 6].map((v) => at(vertex, v));
		at(site, 2).forEach((c, k) =>
			expect(c).toBeCloseTo(corners.reduce((sum, v) => sum + v[k], 0) / 4)
		);
	});
});
