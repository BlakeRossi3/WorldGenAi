import { BORDER, type TerrainTile } from '#lib/data/tiles.ts';
import type { MapInfo } from '#lib/data/contract.ts';
import type { Square } from './prepare.ts';

/*
 * Deltas that grow (TIME-040, D-082). A tile's ground is that of the last year; each spot of a delta knows how far the delta had
 * to reach to fill the sea there, so for an earlier year the sea is put back beyond that.
 */

/** Steps a delta's reach grows by: each makes the tiles that hold it anew. */
const STEPS = 64;
/** How far from its apex a delta may shoal the sea, in its radius (TerrainDetail.Fan). */
const SHOALS = 1.7;
/** Metres the bed falls from a young delta's shore to where its last one will be. */
const FALL = 90;

/** How far each delta near a tile reaches in the year shown, in STEPS, STEPS where it is far away or done growing. `deltas` as in WorldDocument. */
export function reaches(
	deltas: number[],
	reach: number[],
	map: MapInfo,
	[z, x, y]: Square
): number[] {
	const size = map.width / 2 ** z;
	return reach.map((share, k) => {
		const [dx, dy] = [x, y].map((t, axis) => {
			const at = deltas[3 * k + axis];
			return Math.max(t * size - at, 0, at - (t + 1) * size);
		});
		return Math.hypot(dx, dy) < SHOALS * deltas[3 * k + 2] ? Math.ceil(share * STEPS) : STEPS;
	});
}

/** Puts the sea back into a tile where its deltas hadn't come yet. */
export function flood(
	tile: TerrainTile,
	{ width, tileSize }: MapInfo,
	[z, x, y]: Square,
	deltas: number[],
	reach: number[]
): void {
	if (reach.every((share) => share === STEPS)) return;
	const pixel = width / 2 ** z / tileSize;
	const missing = (i: number, j: number) => {
		const p = j * tileSize + i;
		if (!tile.silt[p]) return 0;
		const [px, py] = [(x * tileSize + i + 0.5) * pixel, (y * tileSize + j + 0.5) * pixel];
		const k = reach.findIndex(
			(_, k) => Math.hypot(px - deltas[3 * k], py - deltas[3 * k + 1]) < SHOALS * deltas[3 * k + 2]
		);
		return k < 0 ? 0 : (tile.silt[p] - 1) / 254 - reach[k] / STEPS;
	};
	for (let j = 0; j < tileSize; j++)
		for (let i = 0; i < tileSize; i++) {
			const beyond = missing(i, j);
			if (beyond <= 0) continue;
			const p = j * tileSize + i;
			const deep = Math.sqrt((FALL * beyond) / 1250) * 255;
			tile.depth[p] = tile.cover[p] === 1 ? Math.max(tile.depth[p], deep) : deep;
			tile.elevation[(j + BORDER) * (tileSize + 2 * BORDER) + i + BORDER] = 0;
			[tile.cover[p], tile.use[p]] = [1, 0];
			tile.hand[p] = tile.bank[p] = tile.road[p] = tile.rank[p] = 255;
		}
	const dry = (u: number, v: number) =>
		missing(
			...([u, v].map((t) => Math.min(tileSize - 1, Math.floor(t * tileSize))) as [number, number])
		) <= 0;
	tile.buildings = tile.buildings.filter((b) => dry(b.x, b.y));
}
