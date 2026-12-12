import { describe, expect, it } from 'vitest';
import type { CellMesh } from '#lib/data/contract.ts';
import { cellPolygon, riverSegments, uniqueEdges } from './cells.ts';

// Two unit squares sharing the edge between vertices 1 and 4:
//  0 --- 1 --- 2
//  |  A  |  B  |
//  3 --- 4 --- 5
const mesh: CellMesh = {
	cellCount: 2,
	sites: [0.5, 0.5, 1.5, 0.5],
	vertexCount: 6,
	vertices: [0, 0, 1, 0, 2, 0, 0, 1, 1, 1, 2, 1],
	cellOffsets: [0, 4, 8],
	cellVertices: [0, 1, 4, 3, 1, 2, 5, 4],
	elevation: [0.5, 0.1],
	water: [0, 1],
	downstream: [1, -1],
	flux: [40, 41]
};

describe('cellPolygon', () => {
	it('expands vertex indices into coordinates', () => {
		expect(cellPolygon(mesh, 1)).toEqual([1, 0, 2, 0, 2, 1, 1, 1]);
	});
});

describe('uniqueEdges', () => {
	it('emits shared edges once', () => {
		const edges = uniqueEdges(mesh);
		expect(edges.length / 2).toBe(7);
		const keys = new Set<string>();
		for (let i = 0; i < edges.length; i += 2) keys.add(`${edges[i]}-${edges[i + 1]}`);
		expect(keys.has('1-4')).toBe(true);
		expect(keys.size).toBe(7);
	});
});

describe('riverSegments', () => {
	it('runs from a river cell to the shore of the water it drains into', () => {
		expect(riverSegments(mesh, 30)).toEqual([0.5, 0.5, 1, 0.5, 0.6 * Math.sqrt(40 / 30)]);
	});

	it('skips cells below the river threshold', () => {
		expect(riverSegments(mesh, 50)).toEqual([]);
	});
});
