import type { CellMesh } from '#lib/data/contract.ts';

/** Returns cell `cell`'s polygon as flat [x0, y0, x1, y1, ...] coordinates. */
export function cellPolygon(mesh: CellMesh, cell: number): number[] {
	const points: number[] = [];
	for (let i = mesh.cellOffsets[cell]; i < mesh.cellOffsets[cell + 1]; i++) {
		const v = mesh.cellVertices[i];
		points.push(mesh.vertices[v * 2], mesh.vertices[v * 2 + 1]);
	}
	return points;
}

/**
 * Every Voronoi edge once, as [vertexA, vertexB, cellA, cellB, ...]; cellB is -1 on the map border.
 * Neighboring cells share edges, so this is how we find who borders whom (shorelines) without drawing edges twice.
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
			const key = Math.min(a, b) * mesh.vertexCount + Math.max(a, b);
			const at = index.get(key);
			if (at === undefined) {
				index.set(key, out.length);
				out.push(a, b, cell, -1);
			} else out[at + 3] = cell;
		}
	}
	return Int32Array.from(out);
}

/**
 * River courses as polylines of [x, y, width] points. Each course starts at a source (a river cell nothing drains
 * into), follows `downstream`, and ends at the shore of the sea or a lake, or where it joins a river already traced.
 * Width grows with √flux, so rivers taper toward their sources.
 */
export function riverPaths(mesh: CellMesh, riverFlux: number): number[][] {
	const { sites: s, water, flux, downstream } = mesh;
	const isRiver = (c: number) => water[c] === 0 && flux[c] >= riverFlux && downstream[c] >= 0;
	const width = (c: number) => Math.min(3.5, 0.6 * Math.sqrt(flux[c] / riverFlux));
	const fed = new Uint8Array(mesh.cellCount);
	for (let c = 0; c < mesh.cellCount; c++) if (isRiver(c)) fed[downstream[c]] = 1;

	const traced = new Uint8Array(mesh.cellCount);
	const paths: number[][] = [];
	for (let source = 0; source < mesh.cellCount; source++) {
		if (!isRiver(source) || fed[source]) continue;
		const path: number[] = [];
		for (let c = source; ; c = downstream[c]) {
			path.push(s[c * 2], s[c * 2 + 1], width(c));
			if (traced[c] || !isRiver(c)) break;
			traced[c] = 1;
			const d = downstream[c];
			if (water[d] !== 0) {
				// Stop at the shore, halfway to the water cell's site.
				path.push((s[c * 2] + s[d * 2]) / 2, (s[c * 2 + 1] + s[d * 2 + 1]) / 2, width(c));
				break;
			}
		}
		if (path.length >= 6) paths.push(path);
	}
	return paths;
}

/** Catmull-Rom smoothing of an [x, y, w] polyline: `steps` points per segment, passing through every input point. */
export function smooth(path: number[], steps = 4): number[] {
	const n = path.length / 3;
	const at = (i: number, k: number) => path[Math.max(0, Math.min(n - 1, i)) * 3 + k];
	const out: number[] = [];
	for (let i = 0; i < n - 1; i++) {
		for (let step = 0; step < steps; step++) {
			const t = step / steps;
			for (let k = 0; k < 3; k++) {
				const [p0, p1, p2, p3] = [at(i - 1, k), at(i, k), at(i + 1, k), at(i + 2, k)];
				out.push(
					0.5 *
						(2 * p1 +
							(p2 - p0) * t +
							(2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
							(3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
				);
			}
		}
	}
	out.push(...path.slice(-3));
	return out;
}
