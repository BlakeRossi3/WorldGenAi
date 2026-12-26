import {
	Box3,
	BufferGeometry,
	Float32BufferAttribute,
	Frustum,
	Group,
	Matrix4,
	Mesh,
	OrthographicCamera,
	PlaneGeometry,
	Scene,
	Vector3,
	type RawShaderMaterial,
	type WebGLRenderer
} from 'three';
import type { MapInfo, WorldDocument } from '#lib/data/contract.ts';
import type { Camera } from './camera.ts';
import {
	aimPaint,
	paintMaterial,
	patchMaterials,
	patchUniforms,
	tileTextures,
	wave,
	type TileTextures
} from './terrain.ts';
import { CELLS, TREE_PIXEL, type Prepared, type Square } from './prepare.ts';
import type { Shared } from './space.ts';
import type { TileRequest } from './tile.worker.ts';
import { treeMeshes, type Trees } from './trees.ts';
import { riverMaterial, riverStrips, Rivers } from './water.ts';

interface Tile {
	square: Square;
	heights: Float32Array;
	ranges: Float32Array;
	steep: boolean;
	water: boolean;
	textures: TileTextures;
	rivers: BufferGeometry | null;
	trees: Trees | null;
	/** Milliseconds (performance.now) it was painted (0: not yet), for the fade-in, and last shown, for eviction. */
	born: number;
	shown: number;
}

/** One tile, or part of a coarser one, on screen. */
interface Patch {
	uniforms: ReturnType<typeof patchUniforms> & { uTile: { value: number[] } };
	land: Mesh;
	river: Mesh;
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
function loadTile(
	tile: NonNullable<TileRequest['tile']>,
	signal: AbortSignal
): Promise<Prepared | null> {
	workers ??= [0, 1].map(() => {
		const worker = new Worker(new URL('./tile.worker.ts', import.meta.url), { type: 'module' });
		worker.onmessage = ({ data }: MessageEvent<{ id: number; tile: Prepared | null }>) => {
			loading.get(data.id)!(data.tile);
			loading.delete(data.id);
		};
		return worker;
	});
	const id = loads++;
	const worker = workers[id % 2];
	const send = (request: TileRequest) => worker.postMessage(request);
	send({ id, tile });
	signal.addEventListener('abort', () => send({ id }));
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
	const n = size + 2;
	const [p, q] = [u, v].map((t) => Math.min(size + 0.999, Math.max(0, t * size + 0.5)));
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
/** Zoom must hold still this long (ms) before tiles are requested in earnest: few for levels passed through. */
const SETTLE = 150;
/** Requests in flight at once, so the tiles wanted most aren't queued behind ones that will scroll away. */
const IN_FLIGHT = 6;
/** Zooms 0 to BASE load first and stay: there is always real terrain under the view (ZOOM-017). */
const BASE = 2;
/** Other tiles kept for going back, more on desktops than phones (each holds about 2 MB of textures). */
const CACHE = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 ? 64 : 160;
/** The finest zoom whose pixels hide the corners of rivers drawn straight from point to point. */
const FAR = 3;
/**
 * Quads across a patch: a few pixels each, finer on the closest tiles, which grow as you go on zooming in, and finest on
 * cliffs seen from the side, which coarse ones cut into teeth: on the CLIFFS patches nearest the middle, or a third
 * of them while Pace finds the device too slow.
 */
const [GRID, FINE_GRID, CLIFF_GRID, CLIFFS] = [32, 64, 128, 24];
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
 * a time, painted one or two a frame, and kept in a cache. Until a tile is ready its finer or coarser relatives stand in,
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
	private readonly pending = new Map<string, AbortController>();
	private readonly base: Square[] = [];
	private readonly patches: Patch[] = [];
	private readonly grid = grid(GRID);
	private readonly fineGrid = grid(FINE_GRID);
	private readonly cliffGrid = grid(CLIFF_GRID);
	private readonly easel = new Scene();
	private readonly eye = new OrthographicCamera(); // the paint shader ignores it
	private readonly paint = paintMaterial();
	private readonly canvas = new Mesh(new PlaneGeometry(2, 2), this.paint);
	private mpp = 0;
	private zoomedAt = 0;

	constructor(
		private readonly world: WorldDocument,
		private readonly shared: Shared,
		private readonly renderer: WebGLRenderer,
		private readonly dpr: number
	) {
		this.map = world.map;
		this.metres = this.map.kilometresPerUnit * 1000;
		this.rivers = [1, 4].map((steps) => new Rivers(riverStrips(world.rivers, this.metres, steps)));
		this.canvas.frustumCulled = false;
		this.easel.add(this.canvas);
		let level: Square[] = [[0, 0, 0]];
		for (let z = 0; z <= BASE; z++) {
			this.base.push(...level);
			level = level
				.flatMap(children)
				.filter(([cz, , y]) => (y * this.map.width) / 2 ** cz < this.map.height);
		}
	}

	/** Paints what arrived, shows the tiles `camera` sees and requests those missing; true once all are there. */
	update(camera: Camera): boolean {
		const now = performance.now();
		if (Math.abs(Math.log2(camera.mpp / this.mpp)) > 0.01) {
			this.mpp = camera.mpp;
			this.zoomedAt = now;
		}
		const settled = now - this.zoomedAt >= SETTLE;
		let painted = 0;
		for (const tile of this.tiles.values())
			if (!tile.born && painted++ < (settled ? 2 : 1)) this.paintTile(tile, now);

		const range = (s: Square) => this.range(s);
		const wanted = select(this.map, camera, this.dpr, DETAIL, range);
		for (const tile of this.tiles.values()) if (tile.trees) tile.trees.group.visible = false;
		let used = 0;
		const show = (s: Square, down: number) => {
			const tile = this.ready(s);
			if (!tile && down && this.finer(s, down)) children(s).forEach((c) => show(c, down - 1));
			else if (tile ?? this.nearest(s)) this.draw(s, camera, now, used++);
		};
		for (const s of wanted) show(s, 2);
		this.patches.forEach((p, k) => {
			if (k >= used) p.land.visible = p.river.visible = p.sea.visible = false;
		});

		this.request(wanted, camera, range, settled);
		// Evict the tiles shown longest ago beyond the cache size; never the base.
		const spare = [...this.tiles].filter(([, t]) => t.square[0] > BASE);
		if (spare.length > CACHE)
			spare
				.sort((a, b) => a[1].shown - b[1].shown)
				.slice(0, spare.length - CACHE)
				.forEach(([k, t]) => t.shown < now && this.remove(k, t));
		return wanted.length > 0 && wanted.every((s) => now - (this.ready(s)?.born ?? now) > FADE);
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

	destroy(): void {
		for (const request of this.pending.values()) request.abort();
		this.pending.clear();
		for (const [k, t] of [...this.tiles]) this.remove(k, t);
		for (const p of this.patches)
			for (const m of [p.land, p.river, p.sea]) (m.material as RawShaderMaterial).dispose();
		this.grid.dispose();
		this.fineGrid.dispose();
		this.cliffGrid.dispose();
		this.canvas.geometry.dispose();
		this.paint.dispose();
	}

	/** Lowest and highest ground (metres) of square `s`, judged from the finest ready tile holding it. */
	private range([z, x, y]: Square): [number, number] {
		const tile = this.nearest([z, x, y]);
		if (!tile) return [0, 0];
		const [u, v, w] = within([z, x, y], z - tile.square[0]).map((t) => t * CELLS);
		let [low, high] = [Infinity, -Infinity];
		for (let j = Math.floor(v); j < v + w; j++)
			for (let i = Math.floor(u); i < u + w; i++) {
				low = Math.min(low, tile.ranges[(j * CELLS + i) * 2]);
				high = Math.max(high, tile.ranges[(j * CELLS + i) * 2 + 1]);
			}
		return [low, high];
	}

	private ready(s: Square): Tile | undefined {
		const tile = this.tiles.get(key(s));
		return tile?.born ? tile : undefined;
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
		const size = this.map.width / 2 ** z;
		const tileSize = this.map.width / 2 ** tz;
		const span = tileSize * this.metres;
		const pixel = span / this.map.tileSize;
		const east = (units: number) => (units - camera.x) * this.metres;
		const south = (units: number) => (units - camera.y) * this.metres;
		u.uPatch.value = [east(x * size), south(y * size), size * this.metres, pixel];
		u.uRect.value = within(s, z - tz);
		u.uTile.value = [tx * tileSize, ty * tileSize, tileSize, this.metres];
		u.uWave.value = wave(tx * span, ty * span);
		u.uFoot.value = Math.min(1, this.map.height / tileSize - ty);
		u.uClose.value = pixel < TREE_PIXEL ? 1 : 0;
		const { elev, wet, paint } = tile.textures;
		u.uElev.value = elev;
		u.uWet.value = wet;
		u.uPaint.value = paint.textures[0];
		u.uMatter.value = paint.textures[1] ?? null;
		const old = tz ? this.nearest([tz - 1, tx >> 1, ty >> 1]) : undefined;
		const fade = old ? Math.min(1, (now - tile.born) / FADE) : 1;
		u.uFade.value = fade;
		u.uElevOld.value = (old ?? tile).textures.elev;
		u.uPaintOld.value = (old ?? tile).textures.paint.textures[0];
		if (old) {
			u.uRectOld.value = within(tile.square, tz - old.square[0]);
			old.shown = now;
		}
		patch.sea.geometry = pixel < TREE_PIXEL ? this.fineGrid : this.grid;
		const cliff =
			tile.steep && camera.pitch && slot < (this.shared.uSharp.value < 1 ? CLIFFS / 3 : CLIFFS);
		patch.land.geometry = cliff ? this.cliffGrid : patch.sea.geometry;
		patch.land.visible = true;
		patch.sea.visible = tile.water;
		patch.river.visible = tile.rivers !== null;
		if (tile.rivers) patch.river.geometry = tile.rivers;
		tile.shown = now;
		if (tile.trees) {
			const { group, uniforms, level } = tile.trees;
			const corner = [east(tx * tileSize), south(ty * tileSize)];
			group.visible = true;
			uniforms.uCorner.value = corner;
			uniforms.uGrown.value = fade;
			const eye = camera.view.position;
			const [dx, dy] = [eye.x, -eye.y].map((e, k) =>
				Math.max(corner[k] - e, 0, e - corner[k] - span)
			);
			level((camera.mpp * Math.hypot(dx, dy, eye.z - camera.ground)) / camera.distance / this.dpr);
		}
	}

	private patch(): Patch {
		const uniforms = { ...patchUniforms(this.shared), uTile: { value: [0, 0, 1, 1] } };
		const [land, sea] = patchMaterials(uniforms);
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
			river: mesh(riverMaterial(uniforms), 1),
			sea: mesh(sea, 2)
		};
	}

	/** Requests what is missing and drops requests no longer wanted. */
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
		const needed = [...wanted.map(step), ...woods, ...this.base, ...next.map(step)];
		const keys = new Set(needed.map(key));
		for (const [k, request] of this.pending)
			if (!keys.has(k)) {
				request.abort();
				this.pending.delete(k);
			}
		for (const s of needed) {
			if (this.pending.size >= (settled ? IN_FLIGHT : 2)) break;
			if (!this.tiles.has(key(s)) && !this.pending.has(key(s))) void this.load(s);
		}
	}

	private async load(square: Square): Promise<void> {
		const k = key(square);
		const [z, x, y] = square;
		const { map, metres, world } = this;
		const request = new AbortController();
		this.pending.set(k, request);
		const done = () => this.pending.get(k) === request && this.pending.delete(k);
		const { seed, engineVersion } = world;
		const tile = await loadTile({ seed, engineVersion, map, square }, request.signal);
		// Aborted, or the engine is away: update() asks again in a second if it is still wanted.
		if (!tile) return void setTimeout(done, 1000);
		if (!done()) return;
		const size = map.width / 2 ** z;
		const pixel = (size * metres) / map.tileSize;
		const trees = tile.trees?.length ? treeMeshes(this.shared, tile.trees) : null;
		if (trees) this.group.add(trees.group);
		// Rivers are drawn at least a few pixels wide, so they reach further into coarse tiles.
		const reach = (RIVER_REACH + 3 * pixel) / metres;
		this.tiles.set(k, {
			square,
			heights: tile.elevation,
			ranges: tile.ranges,
			steep: tile.steep,
			water: tile.water,
			textures: tileTextures(tile, map.tileSize),
			rivers: this.rivers[z <= FAR ? 0 : 1].within(x * size, y * size, size, reach),
			trees,
			born: 0,
			shown: performance.now()
		});
	}

	private paintTile(tile: Tile, now: number): void {
		aimPaint(this.paint, tile.textures, this.map, ...tile.square);
		this.renderer.setRenderTarget(tile.textures.paint);
		this.renderer.render(this.easel, this.eye);
		this.renderer.setRenderTarget(null);
		tile.textures.near.dispose();
		tile.born = now;
	}

	private remove(k: string, tile: Tile): void {
		const { elev, wet, near, paint } = tile.textures;
		for (const t of [elev, wet, near, paint]) t.dispose();
		if (tile.rivers) {
			// Its vertices are every tile's (Rivers): only the index is its own.
			for (const name of Object.keys(tile.rivers.attributes)) tile.rivers.deleteAttribute(name);
			tile.rivers.dispose();
		}
		if (tile.trees) {
			this.group.remove(tile.trees.group);
			tile.trees.destroy();
		}
		this.tiles.delete(k);
	}
}
