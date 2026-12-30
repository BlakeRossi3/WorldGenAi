import type { CellMesh } from '#lib/data/contract.ts';

/** One number per Voronoi edge, whichever way round its vertices are given. */
const edgeKey = (mesh: CellMesh, a: number, b: number) =>
	Math.min(a, b) * mesh.vertexCount + Math.max(a, b);

/**
 * Every Voronoi edge once, as [vertexA, vertexB, cellA, cellB, ...]; cellB is -1 on the map border.
 * Neighboring cells share edges, so this draws each edge once.
 */
export function cellEdges(mesh: CellMesh): Int32Array {
	const index = new Map<number, number>();
	const out: number[] = [];
	for (let cell = 0; cell < mesh.cellCount; cell++) {
		const start = mesh.cellOffsets[cell];
		const end = mesh.cellOffsets[cell + 1];
		for (let i = start; i < end; i++) {
			const a = mesh.cellVertices[i];
			const b = mesh.cellVertices[i + 1 < end ? i + 1 : start];
			const key = edgeKey(mesh, a, b);
			const at = index.get(key);
			if (at === undefined) {
				index.set(key, out.length);
				out.push(a, b, cell, -1);
			} else out[at + 3] = cell;
		}
	}
	return Int32Array.from(out);
}

/** A well-mixed unsigned 32-bit hash of up to three integers. */
export function hash(a: number, b: number, c = 0): number {
	let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b1);
	h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
	return (h ^ (h >>> 13)) >>> 0;
}

/** `t` kept within 0 to 1, and eased from one to the other. */
export const clamp = (t: number) => Math.min(1, Math.max(0, t));
export const smooth = (t: number) => {
	const u = clamp(t);
	return u * u * (3 - 2 * u);
};

/** The cells that share an edge with each. */
export function neighbours(mesh: CellMesh): number[][] {
	const near: number[][] = Array.from({ length: mesh.cellCount }, () => []);
	const edges = cellEdges(mesh);
	for (let i = 0; i < edges.length; i += 4)
		if (edges[i + 3] >= 0) {
			near[edges[i + 2]].push(edges[i + 3]);
			near[edges[i + 3]].push(edges[i + 2]);
		}
	return near;
}

/** The largest piece of `cells` that hangs together. */
export function mainland(cells: number[], near: number[][]): number[] {
	const left = new Set(cells);
	let best: number[] = [];
	for (const first of cells) {
		if (!left.delete(first)) continue;
		const piece = [first];
		for (const c of piece) for (const n of near[c]) if (left.delete(n)) piece.push(n);
		if (piece.length > best.length) best = piece;
	}
	return best;
}
