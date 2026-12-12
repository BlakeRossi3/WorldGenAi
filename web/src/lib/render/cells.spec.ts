import { describe, expect, it } from 'vitest';
import type { CellMesh } from '#lib/data/contract.ts';
import { cellEdges, cellPolygon, riverPaths, smooth } from './cells.ts';

// Three unit squares in a row; A drains into B, B into the sea C.
//  0 --- 1 --- 2 --- 3
//  |  A  |  B  |  C  |
//  4 --- 5 --- 6 --- 7
const mesh: CellMesh = {
	cellCount: 3,
	sites: [0.5, 0.5, 1.5, 0.5, 2.5, 0.5],
	vertexCount: 8,
	vertices: [0, 0, 1, 0, 2, 0, 3, 0, 0, 1, 1, 1, 2, 1, 3, 1],
	cellOffsets: [0, 4, 8, 12],
	cellVertices: [0, 1, 5, 4, 1, 2, 6, 5, 2, 3, 7, 6],
	elevation: [0.6, 0.4, 0.1],
	water: [0, 0, 1],
	downstream: [1, 2, -1],
	flux: [30, 31, 32]
};

describe('cellPolygon', () => {
	it('expands vertex indices into coordinates', () => {
		expect(cellPolygon(mesh, 1)).toEqual([1, 0, 2, 0, 2, 1, 1, 1]);
	});
});

describe('cellEdges', () => {
	it('lists shared edges once with both cells', () => {
		const edges = cellEdges(mesh);
		expect(edges.length / 4).toBe(10);
		const shared = [];
		for (let i = 0; i < edges.length; i += 4)
			if (edges[i + 3] >= 0) shared.push([edges[i + 2], edges[i + 3]]);
		expect(shared).toEqual([
			[0, 1],
			[1, 2]
		]);
	});
});

describe('riverPaths', () => {
	it('follows downstream from the source and stops at the shore', () => {
		const [path] = riverPaths(mesh, 30);
		const points = [];
		for (let i = 0; i < path.length; i += 3) points.push([path[i], path[i + 1]]);
		expect(points).toEqual([
			[0.5, 0.5],
			[1.5, 0.5],
			[2, 0.5]
		]);
	});

	it('ignores cells below the river threshold', () => {
		expect(riverPaths(mesh, 100)).toEqual([]);
	});
});

describe('smooth', () => {
	it('passes through the input points', () => {
		const path = [0, 0, 1, 10, 5, 2, 20, 0, 3];
		const out = smooth(path, 4);
		expect(out.slice(0, 3)).toEqual([0, 0, 1]);
		expect(out.slice(12, 15)).toEqual([10, 5, 2]);
		expect(out.slice(-3)).toEqual([20, 0, 3]);
	});
});
