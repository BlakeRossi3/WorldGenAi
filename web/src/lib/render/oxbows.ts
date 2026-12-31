import type { TerrainTile } from '#lib/data/tiles.ts';
import type { MapInfo, WorldDocument } from '#lib/data/contract.ts';
import type { Square } from './prepare.ts';
import { STEPS, subdivide, type Course } from './water.ts';

/*
 * Rivers that move (HYD-015, D-115). The ground is that of the last year, with a channel along every loop the rivers ever ran
 * through. The strips of water swell and shrink with the years by themselves (water.ts); here the ground beside them follows,
 * in three steps: before the river breaks through, while the old loop is a lake, and when it has silted up.
 */

/** The last year of a history, shown until it is told. */
export const YEARS = 10_000;
/** Years before the river breaks through a neck from which water runs there. */
export const OPENS = 40;
/** The coarsest pixels, metres, that show a river's banks. */
const FINE = 20;
/** Metres from the water that the engine tells banks apart. */
const BANK = 25.5;

/** A loop beside a tile, as it is in the year shown: lines of x, y, map units, and metres of half the river's width. */
export interface Bend {
	loop: number[];
	/** The river's course of today across the neck, and before and after it. */
	neck: number[];
	rest: number[][];
	half: number;
	/** Whether the river still runs through the loop, or it is a lake. */
	runs: boolean;
}

/** The courses to draw: the rivers with where and when they broke through, then the loops they left. */
export function courses({ rivers, oxbows }: WorldDocument): Course[] {
	return [
		...rivers.map(({ points }, r) => ({ points, necks: oxbows.filter((o) => o.river === r) })),
		...oxbows
	];
}

/** Tells the loops that matter to a tile in a year. */
export class Oxbows {
	private readonly beside = new Map<string, number[]>();

	constructor(private readonly world: WorldDocument) {}

	/** The numbers of the loops near a square that hold water in `year`, below 0 (~number) where the river runs through still. */
	near([z, x, y]: Square, year: number): number[] {
		const { map, oxbows } = this.world;
		const size = map.width / 2 ** z;
		const metres = map.kilometresPerUnit * 1000;
		if ((size * metres) / map.tileSize > FINE) return [];
		const key = `${z}/${x}/${y}`;
		let beside = this.beside.get(key);
		if (!beside) {
			beside = oxbows.flatMap(({ points }, k) => {
				const reach = (width(points[2]) / 2 + BANK) / metres;
				const inside = [x, y].every((t, axis) => {
					const line = points.filter((_, i) => i % 3 === axis);
					return Math.min(...line) - reach < (t + 1) * size && Math.max(...line) + reach > t * size;
				});
				return inside ? [k] : [];
			});
			this.beside.set(key, beside);
		}
		return beside
			.filter((k) => year < oxbows[k].silted)
			.map((k) => (year < oxbows[k].year - OPENS ? ~k : k));
	}

	/** The loops `near` names. */
	bends(near: number[]): Bend[] {
		const { rivers, oxbows } = this.world;
		return near.map((n) => {
			const { river, from, to, points } = oxbows[n < 0 ? ~n : n];
			const course = rivers[river].points;
			const line = (a: number, b: number) =>
				subdivide(course.slice(3 * Math.max(0, a), 3 * (b + 1)), STEPS).filter((_, i) => i % 3 < 2);
			return {
				loop: subdivide(points, STEPS).filter((_, i) => i % 3 < 2),
				neck: line(from, to),
				rest: [line(from - 4, from), line(to, to + 4)],
				half: width(points[2]) / 2,
				runs: n < 0
			};
		});
	}
}

const width = (strength: number) => Math.min(400, 15 * strength ** 1.5);

/** Puts the water's banks where they were in the year `bends` tell of; no field, road or house stands in it. */
export function bend(tile: TerrainTile, map: MapInfo, [z, x, y]: Square, bends: Bend[]): void {
	const size = map.width / 2 ** z;
	const metres = map.kilometresPerUnit * 1000;
	const pixel = size / map.tileSize;
	for (const { loop, neck, rest, half, runs } of bends) {
		const reach = half + BANK;
		const lines = runs ? [loop, neck] : [loop];
		const [left, top, right, bottom] = [0, 1, 0, 1].map((axis, k) => {
			const all = lines.flat().filter((_, i) => i % 2 === axis);
			const edge = k < 2 ? Math.min(...all) - reach / metres : Math.max(...all) + reach / metres;
			return Math.min(map.tileSize, Math.max(0, (edge - [x, y][axis] * size) / pixel));
		});
		for (let j = Math.floor(top); j < bottom; j++)
			for (let i = Math.floor(left); i < right; i++) {
				const p = j * map.tileSize + i;
				if (tile.cover[p]) continue;
				const [px, py] = [x * size + (i + 0.5) * pixel, y * size + (j + 0.5) * pixel];
				const far = (line: number[]) => distance(line, px, py) * metres - half;
				const off = far(loop);
				if (runs && off > BANK && far(neck) < BANK && rest.every((line) => far(line) > BANK))
					tile.bank[p] = 255;
				if (off < (runs ? BANK : 0)) tile.bank[p] = Math.min(tile.bank[p], Math.max(0, 10 * off));
				if (off < 2) [tile.use[p], tile.road[p]] = [0, 255];
			}
		tile.buildings = tile.buildings.filter(
			(b) => distance(loop, (x + b.x) * size, (y + b.y) * size) * metres > half + 6
		);
	}
}

/** How far a point lies from a line of x, y pairs. */
function distance(line: number[], x: number, y: number): number {
	let least = Infinity;
	for (let k = 0; k + 3 < line.length; k += 2) {
		const [dx, dy] = [line[k + 2] - line[k], line[k + 3] - line[k + 1]];
		const [ox, oy] = [x - line[k], y - line[k + 1]];
		const t = Math.min(1, Math.max(0, (ox * dx + oy * dy) / (dx * dx + dy * dy || 1)));
		least = Math.min(least, (ox - t * dx) ** 2 + (oy - t * dy) ** 2);
	}
	return Math.sqrt(least);
}
