import { describe, expect, it } from 'vitest';
import type { CellMesh } from '#lib/data/contract.ts';
import { cellEdges, cellPolygon, edgeKey, noisyShores, riverPaths, smooth } from './cells.ts';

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
	flux: [30, 31, 32],
	landform: [1, 1, 0]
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

describe('noisyShores', () => {
	const shores = noisyShores(mesh, cellEdges(mesh), 0.1);
	const wiggle = shores.get(edgeKey(mesh, 2, 6)) ?? [];

	it('wiggles only land/water edges, inside the edge-and-sites quadrilateral', () => {
		expect([...shores.keys()]).toEqual([edgeKey(mesh, 2, 6)]);
		expect(wiggle.length).toBeGreaterThan(4);
		for (let i = 0; i < wiggle.length; i += 2) {
			expect(wiggle[i]).toBeGreaterThanOrEqual(1.5);
			expect(wiggle[i]).toBeLessThanOrEqual(2.5);
			expect(wiggle[i + 1]).toBeGreaterThanOrEqual(0);
			expect(wiggle[i + 1]).toBeLessThanOrEqual(1);
		}
	});

	it('is stable and shared by both cells along the shore', () => {
		expect(noisyShores(mesh, cellEdges(mesh), 0.1).get(edgeKey(mesh, 2, 6))).toEqual(wiggle);
		// Land cell B walks 2 → 6; sea cell C closes with 6 → 2: the same points, reversed.
		const b = cellPolygon(mesh, 1, shores);
		const c = cellPolygon(mesh, 2, shores);
		expect(b.slice(4, 4 + wiggle.length)).toEqual(wiggle);
		const reversed: number[] = [];
		for (let j = wiggle.length - 2; j >= 0; j -= 2) reversed.push(wiggle[j], wiggle[j + 1]);
		expect(c.slice(-wiggle.length)).toEqual(reversed);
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
