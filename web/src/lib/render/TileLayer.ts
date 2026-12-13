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
	water: Mesh<Geometry, Shader>;
	/** Shadows and crowns, on the finest tiles. */
	trees: Mesh<Geometry, Shader>[];
	z: number;
	x: number;
	y: number;
	size: number;
}

/** Tile zoom whose pixels are no larger than a screen pixel at `scale` (screen pixels per map unit). */
export function tileZoom(map: MapInfo, scale: number): number {
	const z = Math.ceil(Math.log2((map.width * scale) / map.tileSize));
	return Math.min(map.maxZoom, Math.max(0, z));
}

/** How much the realistic close-up shows over the atlas: none above 400 m per screen pixel, fully from 200 m. */
export function closeUpFade(metresPerPixel: number): number {
	return Math.min(1, Math.max(0, Math.log2(400 / metresPerPixel)));
}

/**
 * Streams terrain tiles for the visible area: requests the tiles at the zoom the view needs, centre first; cancels
 * requests that scroll away; keeps coarser tiles underneath as placeholders until the detail arrives.
 *
 * Each tile draws its land, then (above anything at zIndex 3z + 1, such as rivers) its animated sea and lakes, so the
 * sea covers whatever runs into it: zIndex 3z and 3z + 2 for tile zoom z keep finer tiles above coarser ones. Tiles at
 * the deepest zoom also grow trees (D-022): every tile's shadows, then every tile's crowns, above everything else.
 */
export class TileLayer {
	readonly container = new Container({ sortableChildren: true });
	private readonly tiles = new Map<string, Tile>();
	private readonly pending = new Map<string, AbortController>();

	constructor(
		private readonly seed: number,
		private readonly map: MapInfo,
		private readonly clock: WaterClock
	) {}

	/** Requests the tiles `view` needs at `scale` (device pixels per map unit) and drops those no longer needed. */
	update(view: Rectangle, scale: number): void {
		const { map } = this;
		const z = tileZoom(map, scale);
		const size = map.width / 2 ** z;
		const columns = [
			Math.max(0, Math.floor(view.x / size)),
			Math.min(2 ** z - 1, Math.floor((view.x + view.width) / size))
		];
		const rows = [
			Math.max(0, Math.floor(view.y / size)),
			Math.min(Math.ceil(map.height / size) - 1, Math.floor((view.y + view.height) / size))
		];
		const wanted: [string, number, number, number][] = [];
		for (let y = rows[0]; y <= rows[1]; y++) {
			for (let x = columns[0]; x <= columns[1]; x++) {
				const dx = (x + 0.5) * size - (view.x + view.width / 2);
				const dy = (y + 0.5) * size - (view.y + view.height / 2);
				wanted.push([`${z}/${x}/${y}`, x, y, dx * dx + dy * dy]);
			}
		}
		const keys = new Set(wanted.map(([key]) => key));
		for (const [key, request] of this.pending) {
			if (!keys.has(key)) {
				request.abort();
				this.pending.delete(key);
			}
		}
		for (const [key, t] of this.tiles) {
			const offScreen =
				t.x > view.x + view.width ||
				t.y > view.y + view.height ||
				t.x + t.size < view.x ||
				t.y + t.size < view.y;
			if (t.z > z || offScreen) this.remove(key);
		}

		for (const [key, x, y] of wanted.sort((a, b) => a[3] - b[3])) {
			if (!this.tiles.has(key) && !this.pending.has(key)) this.load(key, z, x, y, size);
		}
	}

	destroy(): void {
		for (const request of this.pending.values()) request.abort();
		for (const key of [...this.tiles.keys()]) this.remove(key);
		this.container.destroy();
	}

	private load(key: string, z: number, x: number, y: number, size: number): void {
		const request = new AbortController();
		this.pending.set(key, request);
		fetchTile(this.seed, z, x, y, this.map.tileSize, request.signal)
			.then((tile) => {
				if (this.pending.get(key) !== request) return;
				this.pending.delete(key);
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
				const water = texture(waterData(tile, this.map), this.map.tileSize);
				const sprite = new Sprite({
					texture: land,
					x: x * size,
					y: y * size,
					width: size,
					height: size
				});
				const mesh = tileMesh(this.clock, land, water, x * size, y * size, size, metresPerUnit);
				sprite.zIndex = 3 * z;
				mesh.zIndex = 3 * z + 2;
				this.container.addChild(sprite, mesh);
				const planted =
					z === this.map.maxZoom
						? plantTrees(tile, this.map, x0, y0, pixel, lines, this.seed)
						: null;
				const trees = planted?.length
					? treeMeshes(this.clock, planted, x * size, y * size, metresPerUnit)
					: [];
				trees.forEach((m, k) => {
					m.zIndex = 3 * z + 3 + k;
					this.container.addChild(m);
				});
				this.tiles.set(key, {
					land: sprite,
					water: mesh,
					trees,
					z,
					x: x * size,
					y: y * size,
					size
				});
			})
			.catch(() => {
				if (this.pending.get(key) === request) this.pending.delete(key);
			});
	}

	private remove(key: string): void {
		const tile = this.tiles.get(key);
		if (!tile) return;
		const { land, water, trees } = tile;
		const textures = [land.texture.source, water.shader?.resources.uWater as { destroy(): void }];
		trees[0]?.geometry.destroy();
		for (const m of trees) {
			m.shader?.destroy();
			m.destroy();
		}
		land.destroy();
		water.shader?.destroy();
		water.geometry.destroy();
		water.destroy();
		for (const t of textures) t.destroy();
		this.tiles.delete(key);
	}
}

/** RGBA pixels as a texture (through a canvas, which keeps the bytes as they are when alpha is opaque). */
function texture(pixels: Uint8ClampedArray, size: number): Texture {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = size;
	canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(pixels), size), 0, 0);
	return Texture.from(canvas);
}
