import {
	Box3,
	BufferGeometry,
	Float32BufferAttribute,
	Frustum,
	Group,
	type InstancedBufferGeometry,
	Matrix4,
	Mesh,
	Vector3,
	type RawShaderMaterial
} from 'three';
import type { MapInfo, WorldDocument } from '#lib/data/contract.ts';
import { loadRiverLevels } from '#lib/data/world.ts';
import { BORDER } from '#lib/data/tiles.ts';
import { houseMeshes, STRIDE, type Houses } from './buildings.ts';
import type { Camera } from './camera.ts';
import { reaches } from './deltas.ts';
import { courses, Oxbows, YEARS } from './oxbows.ts';
import type { Easel } from './easel.ts';
import { GRASS, grassMaterial, TUFTS, tufts } from './grass.ts';
import { lifeMeshes, type Life } from './life.ts';
import type { Realms } from './realms.ts';
import { Painter } from './ground.ts';
import { patchMaterials, patchUniforms, tileTextures, type TileTextures } from './terrain.ts';
import { CELLS, rangeAt, snowline, TREE_PIXEL, type Prepared, type Square } from './prepare.ts';
import type { Shared } from './space.ts';
import type { TileRequest } from './tile.worker.ts';
import { treeMeshes, type Trees } from './trees.ts';
import { brookGeometry, riverMaterial, Rivers, STEPS, wrapped } from './water.ts';

interface Tile {
	square: Square;
	heights: Float32Array;
	ranges: Float32Array;
	water: boolean;
	land: boolean;
	textures: TileTextures;
	rivers: BufferGeometry | null;
	brooks: BufferGeometry | null;
	trees: Trees | null;
	houses: Houses | null;
	/** Its quarries, as raise has them, but for where they are: map units. */
	pits: Float32Array[];
	life: Life | null;
	/** What its rivers and deltas are like on it (`waters`). */
	waters: string;
	/** Milliseconds (performance.now) it was painted (0: not yet), for the fade-in, and last shown, for eviction. */
	born: number;
	/** What it is painted as: its season, and what the year has made of it. */
	look?: string;
	/** The moment that was worked out for. */
	moment: number;
	shown: number;
}

/** One tile, or part of a coarser one, on screen. */
interface Patch {
	uniforms: ReturnType<typeof patchUniforms>;
	land: Mesh;
	grass: Mesh<InstancedBufferGeometry>;
	river: Mesh;
	brook: Mesh;
	sea: Mesh;
}

const key = ([z, x, y]: Square) => `${z}/${x}/${y}`;
const children = ([z, x, y]: Square): Square[] =>
	[0, 1, 2, 3].map((k) => [z + 1, 2 * x + (k & 1), 2 * y + (k >> 1)]);

/** Two, so tiles being planted with trees don't hold up the rest. */
let workers: Worker[] | undefined;
const loading = new Map<number, (tile: Prepared | null) => void>();
let loads = 0;
/** A tile fetched and prepared off the main thread, so its arrival never stalls a frame; null if that failed. */
function loadTile(tile: TileRequest['tile']): Promise<Prepared | null> {
	workers ??= [0, 1].map(() => {
		const worker = new Worker(new URL('./tile.worker.ts', import.meta.url), { type: 'module' });
		worker.onmessage = ({ data }: MessageEvent<{ id: number; tile: Prepared | null }>) => {
			loading.get(data.id)!(data.tile);
			loading.delete(data.id);
		};
		return worker;
	});
	const id = loads++;
	workers[id % 2].postMessage({ id, tile } satisfies TileRequest);
	return new Promise((resolve) => loading.set(id, resolve));
}

/**
 * The squares to draw for `camera`, nearest the middle of the view first: from the whole map down, each square in view is
 * split in four until its height samples are at most `detail` device pixels apart where it is nearest the eye, so a
 * tilted view is fine up close and coarse far off. `range` gives a square's lowest and highest ground, metres.
 */
export function select(
	map: MapInfo,
	camera: Camera,
	dpr: number,
	detail: number,
	range: (s: Square) => [number, number]
): Square[] {
	const metres = map.kilometresPerUnit * 1000;
	const { view, lift } = camera;
	const frustum = new Frustum().setFromProjectionMatrix(
		new Matrix4().multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse)
	);
	const box = new Box3();
	const middle = new Vector3(0, 0, camera.ground);
	const out: { square: Square; away: number }[] = [];
	const visit = (square: Square) => {
		const [z, x, y] = square;
		const size = map.width / 2 ** z;
		if (y * size >= map.height) return;
		const [low, high] = range(square);
		box.min.set((x * size - camera.x) * metres, (camera.y - (y + 1) * size) * metres, low * lift);
		// Room above for trees.
		box.max.set(box.min.x + size * metres, box.min.y + size * metres, high * lift + 40);
		if (!frustum.intersectsBox(box)) return;
		const pixel = (size * metres) / map.tileSize;
		const mpp = ((camera.mpp / dpr) * box.distanceToPoint(view.position)) / camera.distance;
		if (z < map.maxZoom && pixel > detail * mpp) children(square).forEach(visit);
		else out.push({ square, away: box.distanceToPoint(middle) });
	};
	visit([0, 0, 0]);
	return out.sort((a, b) => a.away - b.away).map(({ square }) => square);
}

/** Where square (z, x, y) lies in the square `up` zooms coarser that holds it: its corner and width, 0 to 1. */
export const within = ([, x, y]: Square, up: number): [number, number, number] => {
	const n = 2 ** up;
	return [(x % n) / n, (y % n) / n, 1 / n];
};

/** The height (metres) at (u, v), 0 to 1 across a tile, from its samples: what the shader's heightAt gives. */
export function sample(heights: Float32Array, size: number, u: number, v: number): number {
	const n = size + 2 * BORDER;
	const [p, q] = [u, v].map((t) => Math.min(n - 1.001, Math.max(0, t * size + BORDER - 0.5)));
	const [i, j] = [Math.floor(p), Math.floor(q)];
	const [s, t] = [p - i, q - j];
	const at = (a: number, b: number) => heights[b * n + a];
	return (
		(at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) +
		(at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t
	);
}

/** Device pixels a height sample may cover before a finer tile is drawn; the painted ground has two to a sample. */
const DETAIL = 1.8;
/** Milliseconds a new tile takes to grow out of the coarser one it replaces. */
const FADE = 250;
/** The opening picture waits until ground is within this many zooms of its final detail, or this long (ms). */
const [NEARLY, PATIENCE] = [3, 10000];
/** Zoom must hold still this long (ms) before tiles are requested in earnest: few for levels passed through. */
const SETTLE = 150;
/** Requests in flight at once, so the tiles wanted most aren't queued behind ones that will scroll away; for more, Vercel starts a second server, cold (D-103). */
const IN_FLIGHT = 4;
/** Zooms 0 to BASE load first and stay: there is always real terrain under the view (ZOOM-017). A phone needs no finer ones to see all of the map. */
const BASE = 1;
/** Other tiles kept for going back, more on desktops than phones (each holds about 2 MB of textures). */
const CACHE = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 ? 64 : 160;
/** The finest zoom whose pixels hide the corners of rivers drawn straight from point to point. */
const FAR = 3;
/** Quads across a patch: a few pixels each, and finer on the closest tiles, which grow as you go on zooming in. */
const [GRID, FINE_GRID] = [32, 64];
/** The same where water covers all of a tile, and is level. */
const WATER_GRID = 8;
/** Metres around a tile whose rivers may reach into it: half the widest, 300 m. */
const RIVER_REACH = 150;

/** A patch's vertices: a grid over the square, with a skirt hanging from its edge to hide cracks between zooms. */
function grid(quads: number): BufferGeometry {
	const n = quads + 3;
	const at = (k: number) => Math.min(quads, Math.max(0, k - 1)) / quads;
	const skirt = (k: number) => k === 0 || k === n - 1;
	const position: number[] = [];
	const index: number[] = [];
	for (let j = 0; j < n; j++)
		for (let i = 0; i < n; i++) {
			position.push(at(i), at(j), skirt(i) || skirt(j) ? 1 : 0);
			const v = j * n + i;
			if (i && j) index.push(v - n - 1, v - 1, v - n, v - n, v - 1, v);
		}
	const geometry = new BufferGeometry();
	geometry.setAttribute('aGrid', new Float32BufferAttribute(position, 3));
	geometry.setIndex(index);
	return geometry;
}

/**
 * The ground, streamed as map apps do (D-034): the tiles `select` picks, requested nearest the middle first and a few at
 * a time, painted a few a frame, and kept in a cache. Until a tile is ready its finer or coarser relatives stand in,
 * and it grows out of the coarser one. Zooms 0 to BASE load as soon as the world opens and are never evicted.
 *
 * Each patch on screen draws its land, then rivers, then its animated sea and lakes, so the sea covers whatever runs
 * into it; the finest tiles also grow trees (D-022).
 */
export class TileLayer {
	readonly group = new Group();
	private readonly map: MapInfo;
	private readonly metres: number;
	/** Straight from point to point for the zooms up to FAR, and curved. */
	private readonly rivers: Rivers[];
	private readonly tiles = new Map<string, Tile>();
	private readonly pending = new Set<string>();
	/** What the view needs, the most wanted first, and how many may be on their way at once. */
	private needed: Square[] = [];
	private abreast = 2;
	private gone = false;
	private readonly base: Square[] = [];
	private readonly patches: Patch[] = [];
	private readonly grid = grid(GRID);
	private readonly fineGrid = grid(FINE_GRID);
	private readonly tufts = tufts();
	private readonly waterGrid = grid(WATER_GRID);
	private readonly painter: Painter;
	/**
	 * Whether there is ground to show: once all in view is near its final detail, or else fine tiles stand like walls beside
	 * much coarser ones (RENDER-044).
	 */
	charted = false;
	/** Whether any sea or lake is in view. */
	water = false;
	private mpp = 0;
	private zoomedAt = 0;
	private view = '';
	/** How far each delta reaches in the year shown, as a share: all of it until its history is told. */
	reach: number[];
	/** The year shown. */
	shown = YEARS;
	private readonly oxbows: Oxbows;
	/** Counts the seasons and years shown; the last of each. */
	private moment = 0;
	private season?: readonly number[];
	private year = 0;
	private here = '';

	constructor(
		private readonly world: WorldDocument,
		private readonly shared: Shared,
		easel: Easel,
		private readonly realms: Realms,
		private readonly dpr: number
	) {
		this.map = world.map;
		this.reach = Array.from({ length: world.deltas.length / 3 }, () => 1);
		this.oxbows = new Oxbows(world);
		this.metres = this.map.kilometresPerUnit * 1000;
		this.rivers = [[0], STEPS].map((steps) => new Rivers(courses(world), this.metres, steps));
		void loadRiverLevels(world.seed).then((levels) => {
			for (const rivers of this.rivers) rivers.level(levels);
		});
		this.painter = new Painter(easel, this.map, shared);
		let level: Square[] = [[0, 0, 0]];
		for (let z = 0; z <= BASE; z++) {
			this.base.push(...level);
			level = level
				.flatMap(children)
				.filter(([cz, , y]) => (y * this.map.width) / 2 ** cz < this.map.height);
		}
	}

	/** Paints what arrived, shows the tiles `camera` sees and requests those missing, first those of the view it travels to, `aim`; true once all are there. */
	update(camera: Camera, aim?: Camera): boolean {
		const now = performance.now();
		if (Math.abs(Math.log2(camera.mpp / this.mpp)) > 0.01) {
			this.mpp = camera.mpp;
			this.zoomedAt = now;
		}
		const settled = now - this.zoomedAt >= SETTLE;
		// In a view that holds still a late frame goes unseen, and the ground is complete sooner.
		const view = [camera.x, camera.y, camera.mpp, camera.pitch, camera.bearing].join();
		const paints = !settled ? 1 : view === this.view ? 4 : 2;
		this.view = view;
		const season = this.shared.uSeason.value;
		const here = this.shared.uHere.value.slice(0, 3).join();
		if (season !== this.season || this.realms.shown !== this.year || here !== this.here) {
			[this.season, this.year, this.here] = [season, this.realms.shown, here];
			this.moment++;
		}
		const { moment } = this;
		const look = ({ square }: Tile) => `${season.join()} ${here} ${this.realms.look(square)}`;
		let painted = 0;
		for (const tile of this.tiles.values())
			if (!tile.born && painted++ < paints) {
				this.painter.paint(tile.textures, tile.square);
				[tile.born, tile.look, tile.moment] = [now, look(tile), moment];
			}

		// When the season or the year changes, those in view are painted anew.
		const late = [...this.tiles.values()].filter((t) => {
			if (!t.born || t.moment === moment || now - t.shown > 3000) return false;
			if (look(t) !== t.look) return true;
			t.moment = moment;
			return false;
		});
		for (const tile of late.slice(0, 4)) {
			this.painter.paint(tile.textures, tile.square);
			[tile.look, tile.moment] = [look(tile), moment];
		}

		const range = (s: Square) => this.range(s);
		const wanted = select(this.map, camera, this.dpr, DETAIL, range);
		for (const { trees, houses, life } of this.tiles.values())
			for (const things of [trees, houses, life]) if (things) things.group.visible = false;
		let used = 0;
		const show = (s: Square, down: number) => {
			const tile = this.ready(s);
			if (!tile && down && this.finer(s, down)) children(s).forEach((c) => show(c, down - 1));
			else if (tile ?? this.nearest(s)) this.draw(s, camera, now, used++);
		};
		for (const s of wanted) show(s, 2);
		this.patches.forEach((p, k) => {
			if (k >= used)
				p.land.visible =
					p.grass.visible =
					p.river.visible =
					p.brook.visible =
					p.sea.visible =
						false;
		});
		this.water = this.patches.some((p) => p.sea.visible);
		this.dig(camera);

		if (!this.charted) {
			const first = this.ready([0, 0, 0])?.born ?? now;
			const near = ([z, x, y]: Square) => z - (this.nearest([z, x, y])?.square[0] ?? 0) <= NEARLY;
			// Until the height of the ground is known `wanted` is too coarse; the zoom tells how fine the middle will be.
			const { width, tileSize, maxZoom } = this.map;
			const pixels = (width * this.metres * this.dpr) / (tileSize * DETAIL * camera.mpp);
			const z = Math.min(maxZoom, Math.max(0, Math.ceil(Math.log2(pixels))));
			const at = (units: number) => Math.floor((units * 2 ** z) / width);
			this.charted =
				now - first > PATIENCE ||
				(now > first && near([z, at(camera.x), at(camera.y)]) && wanted.every(near));
		}

		if (aim) {
			aim.ground = this.heightAt(aim.x, aim.y) * aim.lift;
			aim.update();
			this.request(
				[...select(this.map, aim, this.dpr, DETAIL, range), ...wanted],
				aim,
				range,
				true
			);
		} else this.request(wanted, camera, range, settled);
		// Evict the tiles shown longest ago beyond the cache size; never the base.
		const spare = [...this.tiles].filter(([, t]) => t.square[0] > BASE);
		if (spare.length > CACHE)
			spare
				.sort((a, b) => a[1].shown - b[1].shown)
				.slice(0, spare.length - CACHE)
				.forEach(([k, t]) => t.shown < now && this.remove(k, t));
		return (
			!late.length &&
			wanted.length > 0 &&
			wanted.every((s) => this.fresh(s) && now - (this.ready(s)?.born ?? now) > FADE)
		);
	}

	/** Height of the ground (metres) at map point (x, y), from the finest tile there; 0 until one is ready. */
	heightAt(x: number, y: number): number {
		const { width, height, maxZoom, tileSize } = this.map;
		if (x < 0 || y < 0 || x >= width || y >= height) return 0;
		const size = width / 2 ** maxZoom;
		const tile = this.nearest([maxZoom, Math.floor(x / size), Math.floor(y / size)]);
		if (!tile) return 0;
		const [z, tx, ty] = tile.square;
		const n = 2 ** z / width;
		return sample(tile.heights, tileSize, x * n - tx, y * n - ty);
	}

	/** Tells the ground where the quarry nearest to the point looked at is. */
	private dig(camera: Camera): void {
		let near = Infinity;
		for (const [x, y, e, s, ...pit] of [...this.tiles.values()].flatMap(({ pits }) => pits)) {
			const [dx, dy] = [(x - camera.x) * this.metres, (y - camera.y) * this.metres];
			if (Math.hypot(dx, dy) >= near) continue;
			near = Math.hypot(dx, dy);
			this.shared.uPit.value = [dx, dy, e, s];
			this.shared.uPitSize.value = [pit[0] / 2, pit[1] / 2, pit[2]];
			this.shared.uPitStone.value = [pit[14], pit[15]];
		}
	}

	destroy(): void {
		this.gone = true;
		for (const [k, t] of [...this.tiles]) this.remove(k, t);
		for (const p of this.patches)
			for (const m of [p.land, p.grass, p.river, p.brook, p.sea])
				(m.material as RawShaderMaterial).dispose();
		this.grid.dispose();
		this.fineGrid.dispose();
		this.tufts.dispose();
		this.waterGrid.dispose();
		this.painter.destroy();
	}

	/** Lowest and highest ground (metres) of square `s`, judged from the finest ready tile holding it. */
	private range([z, x, y]: Square): [number, number] {
		const tile = this.nearest([z, x, y]);
		if (!tile) return [0, 0];
		const [u, v, w] = within([z, x, y], z - tile.square[0]);
		const n = Math.min(CELLS, 1 / w);
		const at = 2 * rangeAt(n, Math.floor(u * n), Math.floor(v * n));
		return [tile.ranges[at], tile.ranges[at + 1]];
	}

	private ready(s: Square): Tile | undefined {
		const tile = this.tiles.get(key(s));
		return tile?.born ? tile : undefined;
	}

	/** How far its deltas reach on a square in the year shown, and which loops of rivers are there. */
	private waters(s: Square): { reach: number[]; near: number[] } {
		return {
			reach: reaches(this.world.deltas, this.reach, this.map, s),
			near: this.oxbows.near(s, this.shown)
		};
	}

	/** Whether the tile of a square is there as it is in the year shown. */
	private fresh(s: Square): boolean {
		return this.tiles.get(key(s))?.waters === JSON.stringify(this.waters(s));
	}

	/** The finest ready tile holding square `s`, from `s` itself up. */
	private nearest([z, x, y]: Square): Tile | undefined {
		for (let up = 0; up <= z; up++) {
			const tile = this.ready([z - up, x >> up, y >> up]);
			if (tile) return tile;
		}
	}

	/** Whether any tile up to `down` zooms finer is ready inside `s`: left over from zooming out. */
	private finer(s: Square, down: number): boolean {
		return children(s).some((c) => this.ready(c) || (down > 1 && this.finer(c, down - 1)));
	}

	/** Shows square `s` with patch `slot`, from its own tile or the nearest coarser one. */
	private draw(s: Square, camera: Camera, now: number, slot: number): void {
		const tile = this.nearest(s)!;
		const [z, x, y] = s;
		const [tz, tx, ty] = tile.square;
		const patch = (this.patches[slot] ??= this.patch());
		const { uniforms: u } = patch;
		const eye = camera.view.position;
		/** Metres a device pixel covers where a square of ground is nearest the eye. */
		const sees = (corner: number[], across: number) => {
			const [dx, dy] = [eye.x, -eye.y].map((e, k) =>
				Math.max(corner[k] - e, 0, e - corner[k] - across)
			);
			const away = Math.hypot(dx, dy, eye.z - camera.ground);
			return (camera.mpp * away) / camera.distance / this.dpr;
		};
		const size = this.map.width / 2 ** z;
		const tileSize = this.map.width / 2 ** tz;
		const span = tileSize * this.metres;
		const pixel = span / this.map.tileSize;
		const east = (units: number) => (units - camera.x) * this.metres;
		const south = (units: number) => (units - camera.y) * this.metres;
		u.uPatch.value = [east(x * size), south(y * size), size * this.metres, pixel];
		u.uRect.value = within(s, z - tz);
		u.uTile.value = [tx * tileSize, ty * tileSize, tileSize, this.metres];
		u.uWave.value = wrapped(tx * span, ty * span);
		u.uLine.value = [ty, ty + 1].map((row) => snowline(this.map, row * tileSize));
		u.uFoot.value = Math.min(1, this.map.height / tileSize - ty);
		u.uClose.value = pixel < TREE_PIXEL ? 1 : 0;
		const { elev, wet, near, used, paint } = tile.textures;
		u.uElev.value = elev;
		u.uWet.value = wet;
		u.uNear.value = near;
		u.uUsed.value = used;
		u.uPaint.value = paint.textures[0];
		u.uMatter.value = paint.textures[1] ?? null;
		u.uSward.value = paint.textures[2] ?? u.uRealms.value;
		const old = tz ? this.nearest([tz - 1, tx >> 1, ty >> 1]) : undefined;
		const fade = old ? Math.min(1, (now - tile.born) / FADE) : 1;
		u.uFade.value = fade;
		u.uElevOld.value = (old ?? tile).textures.elev;
		u.uPaintOld.value = (old ?? tile).textures.paint.textures[0];
		if (old) {
			u.uRectOld.value = within(tile.square, tz - old.square[0]);
			old.shown = now;
		}
		patch.land.geometry = pixel < TREE_PIXEL ? this.fineGrid : this.grid;
		patch.sea.geometry = tile.land ? patch.land.geometry : this.waterGrid;
		patch.land.visible = tile.land;
		const pixels = sees([east(x * size), south(y * size)], size * this.metres);
		patch.grass.visible = tile.land && u.uClose.value > 0 && pixels < GRASS;
		const thin = Math.min(1, 0.1 / pixels) ** 2;
		// How many of the squares around the eye reach the ground (grass.ts): none when it looks on from far above.
		const reach = (0.5 * size * this.metres * camera.mpp) / (camera.distance * this.dpr * pixels);
		const rings = thin < 1 ? 0 : Math.min(3, Math.max(0, Math.ceil(Math.log2(reach))));
		patch.grass.onBeforeRender = () => {
			this.tufts.instanceCount = Math.ceil(TUFTS * (0.4 * thin + 0.2 * rings));
		};
		u.uThin.value = thin;
		patch.sea.visible = tile.water;
		patch.river.visible = tile.rivers !== null;
		if (tile.rivers) patch.river.geometry = tile.rivers;
		patch.brook.visible = tile.brooks !== null;
		if (tile.brooks) patch.brook.geometry = tile.brooks;
		tile.shown = now;
		const corner = [east(tx * tileSize), south(ty * tileSize)];
		const origin = [(tx * tileSize) / this.map.width, (ty * tileSize) / this.map.height];
		if (tile.houses) {
			const { group, uniforms, lay } = tile.houses;
			group.visible = true;
			lay(corner, sees);
			uniforms.uOrigin.value = origin;
			uniforms.uGrown.value = old && !old.houses ? fade : 1; // those of the coarser tile already stand
		}
		if (tile.life) {
			tile.life.group.visible = sees(corner, span) < 0.9; // beyond that life.ts shows no one
			tile.life.gather();
			tile.life.uniforms.uCorner.value = corner;
			tile.life.uniforms.uOrigin.value = origin;
		}
		if (tile.trees) {
			const { group, uniforms, lay } = tile.trees;
			group.visible = true;
			uniforms.uOrigin.value = origin;
			uniforms.uGrown.value = fade;
			lay(corner, sees);
		}
	}

	private patch(): Patch {
		const uniforms = patchUniforms(this.shared);
		const grass = new Mesh(this.tufts, grassMaterial(uniforms));
		grass.frustumCulled = false;
		grass.renderOrder = -1; // it hides the ground
		this.group.add(grass);
		const [land, sea] = patchMaterials(uniforms);
		const river = riverMaterial(uniforms);
		const mesh = (material: RawShaderMaterial, order: number) => {
			const m = new Mesh(this.grid, material);
			m.frustumCulled = false; // select did
			m.renderOrder = order;
			this.group.add(m);
			return m;
		};
		return {
			uniforms,
			land: mesh(land, 0),
			grass,
			river: mesh(river, 1),
			brook: mesh(river, 1),
			sea: mesh(sea, 2)
		};
	}

	/** Requests what is missing. What is on its way comes, wanted or not: a server goes on with it anyway, and takes few at once (D-103). */
	private request(
		wanted: Square[],
		camera: Camera,
		range: (s: Square) => [number, number],
		settled: boolean
	): void {
		// Last, once the zoom holds still, the tiles a zoom-in would need (ZOOM-018).
		const next = settled ? select(this.map, camera, this.dpr, DETAIL / 2, range).slice(0, 8) : [];
		// Where only much coarser ground is there yet, a tile three zooms finer than it comes first: it sharpens the most,
		// and select needs to know how high the ground stands.
		const step = ([z, x, y]: Square): Square => {
			const up = Math.max(0, z - (this.nearest([z, x, y])?.square[0] ?? -3) - 3);
			return [z - up, x >> up, y >> up];
		};
		// Tiles with trees show the coarser one's painted woods beyond them.
		const woods = wanted
			.filter(([z]) => z === this.map.maxZoom)
			.map(([z, x, y]): Square => [z - 1, x >> 1, y >> 1]);
		this.needed = [...wanted.map(step), ...woods, ...this.base, ...next.map(step)];
		this.abreast = settled ? IN_FLIGHT : 2;
		this.ask();
	}

	/** Loads the next tiles needed: every frame, and when one has arrived, so that slow frames don't keep the network waiting. */
	private ask(): void {
		for (const s of this.needed) {
			if (this.pending.size >= this.abreast) break;
			if (!this.fresh(s) && !this.pending.has(key(s))) void this.load(s);
		}
	}

	private async load(square: Square): Promise<void> {
		const k = key(square);
		const [z, x, y] = square;
		const { map, metres, world } = this;
		this.pending.add(k);
		const { seed, engineVersion, deltas } = world;
		const waters = this.waters(square);
		const { reach, near } = waters;
		const bends = this.oxbows.bends(near);
		const tile = await loadTile({ seed, engineVersion, map, square, deltas, reach, bends });
		// If the engine is away, update() asks again in a second.
		if (!tile) return void setTimeout(() => this.pending.delete(k), 1000);
		this.pending.delete(k);
		if (this.gone) return;
		const size = map.width / 2 ** z;
		const pixel = (size * metres) / map.tileSize;
		const trees = tile.trees?.length ? treeMeshes(this.shared, tile.trees, size * metres) : null;
		const houses = tile.buildings.length
			? houseMeshes(this.shared, tile.buildings, size * metres)
			: null;
		const pits: Float32Array[] = [];
		for (let k = 0; k < tile.buildings.length; k += STRIDE)
			if (tile.buildings[k + 7] === 19) {
				const pit = tile.buildings.slice(k, k + STRIDE);
				pit.set([x * size + pit[0] / metres, y * size + pit[1] / metres]);
				pits.push(pit);
			}
		const life = tile.life?.length ? lifeMeshes(this.shared, tile.life) : null;
		for (const things of [trees, houses, life]) if (things) this.group.add(things.group);
		// Rivers are drawn at least a few pixels wide, so they reach further into coarse tiles.
		const beside = (RIVER_REACH + 3 * pixel) / metres;
		// One whose rivers or deltas have changed takes the place of the old one at once.
		const old = this.tiles.get(k);
		if (old) this.remove(k, old);
		const textures = tileTextures(tile, map.tileSize);
		if (old?.born) this.painter.paint(textures, square);
		this.tiles.set(k, {
			square,
			heights: tile.elevation,
			ranges: tile.ranges,
			water: tile.water,
			land: tile.land,
			textures,
			rivers: this.rivers[z <= FAR ? 0 : 1].within(x * size, y * size, size, beside),
			brooks: brookGeometry(tile.brooks, x * size, y * size, size, metres),
			trees,
			houses,
			pits,
			life,
			waters: JSON.stringify(waters),
			born: old?.born ?? 0,
			moment: -1,
			shown: performance.now()
		});
		this.ask();
	}

	private remove(k: string, tile: Tile): void {
		const { elev, wet, near, used, paint } = tile.textures;
		for (const t of [elev, wet, near, used, paint]) t.dispose();
		if (tile.rivers) {
			// Its vertices are every tile's (Rivers): only the index is its own.
			for (const name of Object.keys(tile.rivers.attributes)) tile.rivers.deleteAttribute(name);
			tile.rivers.dispose();
		}
		tile.brooks?.dispose();
		for (const things of [tile.trees, tile.houses, tile.life])
			if (things) {
				this.group.remove(things.group);
				things.destroy();
			}
		this.tiles.delete(k);
	}
}
