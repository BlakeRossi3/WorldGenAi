import {
	Container,
	Sprite,
	Texture,
	type Geometry,
	type Mesh,
	type Rectangle,
	type Shader
} from 'pixi.js';
import type { MapInfo } from '#lib/data/contract.ts';
import { fetchTile } from '#lib/data/tiles.ts';
import { shadeTile, waterData } from './terrainShade.ts';
import { treeMeshes } from './trees.ts';
import { plantTrees } from './vegetation.ts';
import { tileMesh, type WaterClock } from './water.ts';

interface Tile {
	land: Sprite;
	/** Animated sea and lakes; none on dry tiles. */
	water?: Mesh<Geometry, Shader>;
	/** Shadows and crowns, on the finest tiles. */
	trees: Mesh<Geometry, Shader>[];
	z: number;
	/** Milliseconds (performance.now) it became ready, for the fade-in, and it was last shown, for eviction. */
	born: number;
	shown: number;
}

/** Tile zoom whose pixels are nearest a screen pixel at `scale` (screen pixels per map unit), as map apps choose. */
export function tileZoom(map: MapInfo, scale: number): number {
	const z = Math.round(Math.log2((map.width * scale) / map.tileSize));
	return Math.min(map.maxZoom, Math.max(0, z));
}

/** How much the realistic close-up shows over the atlas: none above 400 m per screen pixel, fully from 200 m. */
export function closeUpFade(metresPerPixel: number): number {
	return Math.min(1, Math.max(0, Math.log2(400 / metresPerPixel)));
}

const key = (z: number, x: number, y: number) => `${z}/${x}/${y}`;

/** Tiles of zoom `z` covering `view` (map units), nearest the view's centre first, as [z, x, y]. */
export function covering(map: MapInfo, view: Rectangle, z: number): [number, number, number][] {
	const size = map.width / 2 ** z;
	const rows = Math.ceil(map.height / size);
	const [cx, cy] = [view.x + view.width / 2, view.y + view.height / 2];
	const out: [number, number, number][] = [];
	const [top, bottom] = [Math.floor(view.y / size), Math.floor((view.y + view.height) / size)];
	const [left, right] = [Math.floor(view.x / size), Math.floor((view.x + view.width) / size)];
	for (let y = Math.max(0, top); y <= Math.min(rows - 1, bottom); y++)
		for (let x = Math.max(0, left); x <= Math.min(2 ** z - 1, right); x++)
			out.push([x, y, ((x + 0.5) * size - cx) ** 2 + ((y + 0.5) * size - cy) ** 2]);
	return out.sort((a, b) => a[2] - b[2]).map(([x, y]) => [z, x, y]);
}

/**
 * What stands in for tile (z, x, y) until it is ready (`ready` says which are): its nearest ready ancestor, and its
 * ready descendants up to two zooms finer (left over from zooming in), so the view never shows a hole.
 */
export function standIns(z: number, x: number, y: number, ready: (k: string) => boolean): string[] {
	const out: string[] = [];
	for (let up = 1; up <= z; up++) {
		const k = key(z - up, x >> up, y >> up);
		if (ready(k)) {
			out.push(k);
			break;
		}
	}
	for (let down = 1; down <= 2; down++)
		for (let j = 0; j < 1 << down; j++)
			for (let i = 0; i < 1 << down; i++) {
				const k = key(z + down, (x << down) + i, (y << down) + j);
				if (ready(k)) out.push(k);
			}
	return out;
}

/** Milliseconds a new tile takes to fade in over what stood in for it. */
const FADE = 180;
/** Zoom must hold still this long (ms) before tiles of a new zoom are requested: no requests for levels passed through. */
const SETTLE = 150;
/** Requests in flight at once, so the tiles wanted most aren't queued behind ones that will scroll away. */
const IN_FLIGHT = 6;
/** Ready tiles kept for going back, more on desktops than phones (each holds up to 0.5 MB of textures). */
const CACHE = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 ? 96 : 256;

/**
 * Streams terrain tiles for the visible area, as map apps do: tiles of the zoom nearest the screen's resolution,
 * requested centre first once the zoom holds still, a few at a time; ready tiles kept in a cache; until a tile is
 * ready its nearest ready ancestor or descendants stand in, and it fades in over them.
 *
 * Each tile draws its land, then (above anything at zIndex 3z + 1, such as rivers) its animated sea and lakes, so the
 * sea covers whatever runs into it: zIndex 3z and 3z + 2 for tile zoom z keep finer tiles above coarser ones. Tiles at
 * the deepest zoom also grow trees (D-022): every tile's shadows, then every tile's crowns, above everything else.
 */
export class TileLayer {
	readonly container = new Container({ sortableChildren: true });
	private readonly tiles = new Map<string, Tile>();
	private readonly pending = new Map<string, AbortController>();
	private level = NaN;
	private movedAt = 0;
	private timer = 0;

	/** `replan` asks for another update() soon: when the zoom settles, a tile arrives, or a fade runs. */
	constructor(
		private readonly seed: number,
		private readonly map: MapInfo,
		private readonly clock: WaterClock,
		private readonly replan: () => void
	) {}

	/** Shows and requests the tiles `view` needs at `scale` (device pixels per map unit). */
	update(view: Rectangle, scale: number): void {
		const now = performance.now();
		const z = tileZoom(this.map, scale);
		if (Math.abs(Math.log2(scale) - this.level) > 0.01) {
			this.level = Math.log2(scale);
			this.movedAt = now;
		}
		const settled = now - this.movedAt >= SETTLE;
		const wanted = covering(this.map, view, z);
		const ready = (k: string) => this.tiles.has(k);

		// Show each wanted tile, with stand-ins while it is missing or still fading in.
		const show = new Set<string>();
		let fading = false;
		for (const [tz, x, y] of wanted) {
			const k = key(tz, x, y);
			const tile = this.tiles.get(k);
			if (tile) show.add(k);
			if (!tile || now - tile.born < FADE) for (const s of standIns(tz, x, y, ready)) show.add(s);
		}
		for (const [k, tile] of this.tiles) {
			const visible = show.has(k);
			const alpha = Math.min(1, (now - tile.born) / FADE);
			fading ||= visible && alpha < 1;
			for (const part of [tile.land, tile.water, ...tile.trees]) {
				if (!part) continue;
				part.visible = visible;
				part.alpha = alpha;
			}
			if (visible) tile.shown = now;
		}

		if (settled) {
			const keys = new Set(wanted.map(([tz, x, y]) => key(tz, x, y)));
			for (const [k, request] of this.pending)
				if (!keys.has(k)) {
					request.abort();
					this.pending.delete(k);
				}
			for (const [tz, x, y] of wanted) {
				if (this.pending.size >= IN_FLIGHT) break;
				if (!this.tiles.has(key(tz, x, y)) && !this.pending.has(key(tz, x, y))) this.load(tz, x, y);
			}
		} else {
			clearTimeout(this.timer);
			this.timer = window.setTimeout(this.replan, SETTLE);
		}
		if (fading) this.replan();

		// Evict the tiles shown longest ago beyond the cache size.
		if (this.tiles.size > CACHE)
			[...this.tiles]
				.filter(([k]) => !show.has(k))
				.sort((a, b) => a[1].shown - b[1].shown)
				.slice(0, this.tiles.size - CACHE)
				.forEach(([k]) => this.remove(k));
	}

	destroy(): void {
		clearTimeout(this.timer);
		for (const request of this.pending.values()) request.abort();
		for (const k of [...this.tiles.keys()]) this.remove(k);
		this.container.destroy();
	}

	private load(z: number, x: number, y: number): void {
		const k = key(z, x, y);
		const request = new AbortController();
		this.pending.set(k, request);
		fetchTile(this.seed, z, x, y, this.map.tileSize, request.signal)
			.then((tile) => {
				if (this.pending.get(k) !== request) return;
				this.pending.delete(k);
				const size = this.map.width / 2 ** z;
				const metresPerUnit = this.map.kilometresPerUnit * 1000;
				const { height, snowlineNorth: north, snowlineSouth: south } = this.map;
				const snowline = (mapY: number) => north + ((south - north) * mapY) / height;
				const lines: [number, number] = [snowline(y * size), snowline((y + 1) * size)];
				const [x0, y0, pixel] = [
					x * size * metresPerUnit,
					y * size * metresPerUnit,
					(size / this.map.tileSize) * metresPerUnit
				];
				const land = texture(shadeTile(tile, this.map, x0, y0, pixel, lines), this.map.tileSize);
				const sprite = new Sprite({
					texture: land,
					x: x * size,
					y: y * size,
					width: size,
					height: size
				});
				sprite.zIndex = 3 * z;
				this.container.addChild(sprite);
				// Only tiles with sea or lake get the animated water.
				let water: Mesh<Geometry, Shader> | undefined;
				if (tile.cover.some((c) => c !== 0)) {
					const data = texture(waterData(tile, this.map), this.map.tileSize);
					water = tileMesh(this.clock, land, data, x * size, y * size, size, metresPerUnit);
					water.zIndex = 3 * z + 2;
					this.container.addChild(water);
				}
				const planted =
					z === this.map.maxZoom
						? plantTrees(tile, this.map, x0, y0, pixel, lines, this.seed)
						: null;
				const trees = planted?.length
					? treeMeshes(this.clock, planted, x * size, y * size, metresPerUnit)
					: [];
				trees.forEach((m, n) => {
					m.zIndex = 3 * z + 3 + n;
					this.container.addChild(m);
				});
				const now = performance.now();
				this.tiles.set(k, { land: sprite, water, trees, z, born: now, shown: now });
				this.replan();
			})
			.catch(() => {
				if (this.pending.get(k) !== request) return;
				this.pending.delete(k);
				this.replan();
			});
	}

	private remove(k: string): void {
		const tile = this.tiles.get(k);
		if (!tile) return;
		const { land, water, trees } = tile;
		trees[0]?.geometry.destroy();
		for (const m of trees) {
			m.shader?.destroy();
			m.destroy();
		}
		if (water) {
			(water.shader?.resources.uWater as { destroy(): void }).destroy();
			water.shader?.destroy();
			water.geometry.destroy();
			water.destroy();
		}
		land.texture.source.destroy();
		land.destroy();
		this.tiles.delete(k);
	}
}

/** RGBA pixels as a texture (through a canvas, which keeps the bytes as they are when alpha is opaque). */
function texture(pixels: Uint8ClampedArray, size: number): Texture {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = size;
	canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(pixels), size), 0, 0);
	return Texture.from(canvas);
}
