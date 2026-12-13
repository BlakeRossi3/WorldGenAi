import { Geometry, Graphics, Mesh, Shader } from 'pixi.js';
import type { CellMesh } from '#lib/data/contract.ts';
import { stipple } from './cells.ts';
import { atlas } from './palette.ts';

/** Biome ids of the contract. */
const enum B {
	Boreal = 4,
	Temperate = 5,
	TemperateRain = 6,
	Savanna = 9,
	Tropical = 10,
	Rain = 11,
	Marsh = 12
}

const rgb = (c: number) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

/** A land cell's tint: its biome's, darkened as its landform darkens the parchment. */
function tint(mesh: CellMesh, cell: number): number[] {
	const [base, shade, paper] = [
		atlas.biome[mesh.biome[cell]],
		atlas.landform[mesh.landform[cell]],
		atlas.parchment
	].map(rgb);
	return base.map((c, i) => (c * shade[i]) / paper[i]);
}

/**
 * Colours for the land wash, RGB per cell site and per Voronoi vertex. A vertex takes the mean tint of the land cells
 * meeting there, so colours blend across cell borders instead of stepping; a water cell's site takes the mean of its
 * vertices, so the wash runs on smoothly under a noisy shore that bulges into it.
 */
export function washColours(mesh: CellMesh): { site: Float32Array; vertex: Float32Array } {
	const vertex = new Float32Array(mesh.vertexCount * 3);
	const count = new Uint8Array(mesh.vertexCount);
	const site = new Float32Array(mesh.cellCount * 3);
	for (let cell = 0; cell < mesh.cellCount; cell++) {
		if (mesh.water[cell] !== 0) continue;
		const c = tint(mesh, cell);
		site.set(c, cell * 3);
		for (let i = mesh.cellOffsets[cell]; i < mesh.cellOffsets[cell + 1]; i++) {
			const v = mesh.cellVertices[i];
			for (let k = 0; k < 3; k++) vertex[v * 3 + k] += c[k];
			count[v]++;
		}
	}
	const paper = rgb(atlas.parchment);
	for (let v = 0; v < mesh.vertexCount; v++)
		for (let k = 0; k < 3; k++)
			vertex[v * 3 + k] = count[v] ? vertex[v * 3 + k] / count[v] : paper[k];
	for (let cell = 0; cell < mesh.cellCount; cell++) {
		if (mesh.water[cell] === 0) continue;
		const [start, end] = [mesh.cellOffsets[cell], mesh.cellOffsets[cell + 1]];
		for (let i = start; i < end; i++)
			for (let k = 0; k < 3; k++)
				site[cell * 3 + k] += vertex[mesh.cellVertices[i] * 3 + k] / (end - start);
	}
	return { site, vertex };
}

const program = {
	vertex: /* glsl */ `
in vec2 aPosition;
in vec3 aColor;
out vec3 vColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
	mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
	vColor = aColor;
}`,
	fragment: /* glsl */ `
in vec3 vColor;
out vec4 finalColor;
void main() { finalColor = vec4(vColor, 1.0); }`
};

/** The land wash: every cell as a fan of triangles from its site, coloured by washColours (clip it to the shore). */
export function washMesh(mesh: CellMesh): Mesh<Geometry, Shader> {
	const { site, vertex } = washColours(mesh);
	const position: number[] = [];
	const colour: number[] = [];
	for (let cell = 0; cell < mesh.cellCount; cell++) {
		const [start, end] = [mesh.cellOffsets[cell], mesh.cellOffsets[cell + 1]];
		for (let i = start; i < end; i++) {
			const [a, b] = [mesh.cellVertices[i], mesh.cellVertices[i + 1 < end ? i + 1 : start]];
			position.push(
				mesh.sites[cell * 2],
				mesh.sites[cell * 2 + 1],
				mesh.vertices[a * 2],
				mesh.vertices[a * 2 + 1]
			);
			position.push(mesh.vertices[b * 2], mesh.vertices[b * 2 + 1]);
			colour.push(...site.subarray(cell * 3, cell * 3 + 3), ...vertex.subarray(a * 3, a * 3 + 3));
			colour.push(...vertex.subarray(b * 3, b * 3 + 3));
		}
	}
	const geometry = new Geometry({
		attributes: {
			aPosition: { buffer: new Float32Array(position), format: 'float32x2' },
			aColor: { buffer: new Float32Array(colour), format: 'float32x3' }
		}
	});
	return new Mesh({ geometry, shader: Shader.from({ gl: program }) });
}

/**
 * Atlas symbols for biomes, drawn in ink like an engraver's: clustered trees in forests (conifers in boreal and
 * temperate rain forest), lone trees on savanna, tufts in marsh. Points come from one jittered lattice per kind
 * (stipple), sorted north to south so nearer trees overlap farther ones; on coastal cells only near the site, so no
 * symbol hangs over the noisy shore.
 */
export function biomeSymbols(mesh: CellMesh): Graphics {
	const coastal = new Uint8Array(mesh.cellCount);
	const wet = new Uint8Array(mesh.vertexCount);
	const corners = (cell: number) =>
		mesh.cellVertices.slice(mesh.cellOffsets[cell], mesh.cellOffsets[cell + 1]);
	for (let cell = 0; cell < mesh.cellCount; cell++)
		if (mesh.water[cell]) for (const v of corners(cell)) wet[v] = 1;
	for (let cell = 0; cell < mesh.cellCount; cell++)
		coastal[cell] = corners(cell).some((v) => wet[v]) ? 1 : 0;

	const kinds: [number[], number, 'conifer' | 'tree' | 'tuft'][] = [
		[[B.Boreal, B.TemperateRain], 6, 'conifer'],
		[[B.Temperate, B.Tropical, B.Rain], 6.5, 'tree'],
		[[B.Savanna], 16, 'tree'],
		[[B.Marsh], 7, 'tuft']
	];
	const symbols: [number, number, 'conifer' | 'tree' | 'tuft'][] = [];
	for (const [biomes, spacing, kind] of kinds) {
		for (let cell = 0; cell < mesh.cellCount; cell++) {
			if (mesh.water[cell] || !biomes.includes(mesh.biome[cell])) continue;
			const dots = stipple(mesh, [cell], spacing);
			const [sx, sy] = [mesh.sites[cell * 2], mesh.sites[cell * 2 + 1]];
			for (let i = 0; i < dots.length; i += 2)
				if (!coastal[cell] || Math.hypot(dots[i] - sx, dots[i + 1] - sy) < 3)
					symbols.push([dots[i], dots[i + 1], kind]);
		}
	}

	const g = new Graphics();
	const line = { width: 0.3, color: atlas.ink, alpha: 0.65 };
	for (const [x, y, kind] of symbols.sort((a, b) => a[1] - b[1])) {
		if (kind === 'tree') {
			g.moveTo(x, y + 0.8)
				.lineTo(x, y + 2.2)
				.stroke(line);
			g.circle(x, y - 0.3, 1.8)
				.fill(atlas.tree)
				.stroke(line);
		} else if (kind === 'conifer') {
			g.poly([x, y - 2.8, x + 1.4, y + 1.5, x - 1.4, y + 1.5])
				.fill(atlas.tree)
				.stroke(line);
		} else {
			g.moveTo(x - 1.1, y)
				.lineTo(x - 0.7, y - 1)
				.moveTo(x, y)
				.lineTo(x, y - 1.3)
				.moveTo(x + 1.1, y)
				.lineTo(x + 0.7, y - 1);
			g.moveTo(x - 1.6, y + 0.2)
				.lineTo(x + 1.6, y + 0.2)
				.stroke({ ...line, alpha: 0.6 });
		}
	}
	return g;
}
