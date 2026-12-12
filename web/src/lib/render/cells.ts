import type { CellMesh } from '#lib/data/contract.ts';

/** One number per Voronoi edge, whichever way round its vertices are given. */
export const edgeKey = (mesh: CellMesh, a: number, b: number) =>
	Math.min(a, b) * mesh.vertexCount + Math.max(a, b);

/**
 * Returns cell `cell`'s polygon as flat [x0, y0, x1, y1, ...] coordinates. Edges found in `shores` follow their
 * noisy line instead of running straight.
 */
export function cellPolygon(
	mesh: CellMesh,
	cell: number,
	shores?: Map<number, number[]>
): number[] {
	const { vertices: v, cellVertices: cv } = mesh;
	const start = mesh.cellOffsets[cell];
	const end = mesh.cellOffsets[cell + 1];
	const points: number[] = [];
	for (let i = start; i < end; i++) {
		const a = cv[i];
		const b = cv[i + 1 < end ? i + 1 : start];
		points.push(v[a * 2], v[a * 2 + 1]);
		const wiggle = shores?.get(edgeKey(mesh, a, b));
		if (wiggle && a < b) points.push(...wiggle);
		else if (wiggle)
			for (let j = wiggle.length - 2; j >= 0; j -= 2) points.push(wiggle[j], wiggle[j + 1]);
	}
	return points;
}

/**
 * Red Blob "noisy edges" for every land/water edge: the edge is split recursively at a random point on the line
 * between its two cell sites, which keeps each wiggle inside the quadrilateral of edge and sites, so neighbouring
 * edges never cross. Seeded by the edge's vertices, so an edge always wiggles the same way. Returns, per edge key,
 * the points strictly between its lower- and higher-numbered vertex.
 */
export function noisyShores(
	mesh: CellMesh,
	edges: Int32Array,
	minLength = 2
): Map<number, number[]> {
	const { vertices: v, sites: s, water } = mesh;
	const shores = new Map<number, number[]>();
	for (let i = 0; i < edges.length; i += 4) {
		const [a, b, p, q] = [
			Math.min(edges[i], edges[i + 1]),
			Math.max(edges[i], edges[i + 1]),
			edges[i + 2],
			edges[i + 3]
		];
		if (q < 0 || (water[p] === 0) === (water[q] === 0)) continue;
		const rand = mulberry32(Math.imul(a, 0x9e3779b1) ^ b);
		const out: number[] = [];
		const split = (
			ax: number,
			ay: number,
			bx: number,
			by: number,
			px: number,
			py: number,
			qx: number,
			qy: number
		) => {
			if (Math.hypot(bx - ax, by - ay) < minLength) return;
			const t = 0.25 + 0.5 * rand();
			const cx = px + (qx - px) * t;
			const cy = py + (qy - py) * t;
			split(ax, ay, cx, cy, (ax + px) / 2, (ay + py) / 2, (ax + qx) / 2, (ay + qy) / 2);
			out.push(cx, cy);
			split(cx, cy, bx, by, (bx + px) / 2, (by + py) / 2, (bx + qx) / 2, (by + qy) / 2);
		};
		split(
			v[a * 2],
			v[a * 2 + 1],
			v[b * 2],
			v[b * 2 + 1],
			s[p * 2],
			s[p * 2 + 1],
			s[q * 2],
			s[q * 2 + 1]
		);
		shores.set(edgeKey(mesh, a, b), out);
	}
	return shores;
}

/** Small seeded PRNG (mulberry32) for stable per-edge noise; rendering only, not part of world determinism. */
function mulberry32(seed: number): () => number {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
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

/**
 * River courses as polylines of [x, y, strength] points. Each course starts at a source (a river cell nothing drains
 * into), follows `downstream`, and ends at the shore of the sea or a lake, or where it joins a river already traced.
 * Strength is √(flux / riverFlux): 1 at a source, growing downstream; callers turn it into a width.
 */
export function riverPaths(mesh: CellMesh, riverFlux: number): number[][] {
	const { sites: s, water, flux, downstream } = mesh;
	const isRiver = (c: number) => water[c] === 0 && flux[c] >= riverFlux && downstream[c] >= 0;
	const width = (c: number) => Math.sqrt(flux[c] / riverFlux);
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
