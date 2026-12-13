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
 * Stipple for `cells`: points of one global hex lattice `spacing` apart, each nudged by a stable hash and a quarter
 * left out (hand-stippled, so cell edges don't show), that fall inside them, flat [x0, y0, ...]. Neighbouring cells
 * continue the same lattice, so the pattern has no seams.
 */
export function stipple(mesh: CellMesh, cells: number[], spacing: number): number[] {
	const dots: number[] = [];
	const rowHeight = spacing * 0.866;
	for (const cell of cells) {
		const p = cellPolygon(mesh, cell);
		const xs = p.filter((_, i) => i % 2 === 0);
		const ys = p.filter((_, i) => i % 2 === 1);
		const [left, right] = [Math.min(...xs) - spacing, Math.max(...xs) + spacing];
		for (
			let row = Math.floor(Math.min(...ys) / rowHeight) - 1;
			row * rowHeight <= Math.max(...ys) + spacing;
			row++
		) {
			for (let column = Math.floor(left / spacing); column * spacing <= right; column++) {
				const h = hash(column, row);
				const x = (column + (row & 1) * 0.5 + ((h & 255) / 255 - 0.5) * 0.6) * spacing;
				const y = (row + (((h >> 8) & 255) / 255 - 0.5) * 0.6) * rowHeight;
				if ((h >> 16) % 4 !== 0 && inside(p, x, y)) dots.push(x, y);
			}
		}
	}
	return dots;
}

/** 1 for each land cell touching water (a polygon corner shared with a water cell), else 0. */
export function coastalCells(mesh: CellMesh): Uint8Array {
	const corners = (cell: number) =>
		mesh.cellVertices.slice(mesh.cellOffsets[cell], mesh.cellOffsets[cell + 1]);
	const wet = new Uint8Array(mesh.vertexCount);
	for (let cell = 0; cell < mesh.cellCount; cell++)
		if (mesh.water[cell]) for (const v of corners(cell)) wet[v] = 1;
	const coastal = new Uint8Array(mesh.cellCount);
	for (let cell = 0; cell < mesh.cellCount; cell++)
		coastal[cell] = !mesh.water[cell] && corners(cell).some((v) => wet[v]) ? 1 : 0;
	return coastal;
}

/** A well-mixed unsigned 32-bit hash of up to three integers. */
export function hash(a: number, b: number, c = 0): number {
	let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b1);
	h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
	return (h ^ (h >>> 13)) >>> 0;
}

// Even-odd ray cast; a point on the boundary counts for one side only, so neighbours never both claim it.
function inside(p: number[], x: number, y: number): boolean {
	let hit = false;
	for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
		if (
			p[i + 1] > y !== p[j + 1] > y &&
			x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]
		)
			hit = !hit;
	return hit;
}
