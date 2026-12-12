import type { CellMesh } from '#lib/data/contract.ts';

/** Returns cell `cell`'s polygon as flat [x0, y0, x1, y1, ...] coordinates. */
export function cellPolygon(mesh: CellMesh, cell: number): number[] {
	const start = mesh.cellOffsets[cell];
	const end = mesh.cellOffsets[cell + 1];
	const points: number[] = new Array<number>((end - start) * 2);
	for (let i = start; i < end; i++) {
		const v = mesh.cellVertices[i];
		points[(i - start) * 2] = mesh.vertices[v * 2];
		points[(i - start) * 2 + 1] = mesh.vertices[v * 2 + 1];
	}
	return points;
}

/**
 * Unique Voronoi edges as pairs of vertex indices [a0, b0, a1, b1, ...]. Neighboring cells share edges, so drawing
 * every polygon outline would stroke each edge twice (and look heavier where alpha overlaps).
 */
export function uniqueEdges(mesh: CellMesh): Uint32Array {
	const seen = new Set<number>();
	const edges: number[] = [];
	for (let cell = 0; cell < mesh.cellCount; cell++) {
		const start = mesh.cellOffsets[cell];
		const end = mesh.cellOffsets[cell + 1];
		for (let i = start; i < end; i++) {
			const a = mesh.cellVertices[i];
			const b = mesh.cellVertices[i + 1 < end ? i + 1 : start];
			const lo = Math.min(a, b);
			const hi = Math.max(a, b);
			const key = lo * mesh.vertexCount + hi;
			if (!seen.has(key)) {
				seen.add(key);
				edges.push(lo, hi);
			}
		}
	}
	return Uint32Array.from(edges);
}

/**
 * River segments as [x0, y0, x1, y1, width, ...]: one per land cell whose flux reaches `riverFlux`, from its site
 * toward its downstream neighbor. A segment that enters water stops halfway, at the shore. Width grows with the
 * square root of flux, so rivers taper toward their sources.
 */
export function riverSegments(mesh: CellMesh, riverFlux: number): number[] {
	const out: number[] = [];
	const s = mesh.sites;
	for (let cell = 0; cell < mesh.cellCount; cell++) {
		const down = mesh.downstream[cell];
		if (mesh.water[cell] !== 0 || mesh.flux[cell] < riverFlux || down < 0) continue;
		const t = mesh.water[down] === 0 ? 1 : 0.5;
		const [x, y] = [s[cell * 2], s[cell * 2 + 1]];
		out.push(x, y, x + (s[down * 2] - x) * t, y + (s[down * 2 + 1] - y) * t);
		out.push(Math.min(3.5, 0.6 * Math.sqrt(mesh.flux[cell] / riverFlux)));
	}
	return out;
}
