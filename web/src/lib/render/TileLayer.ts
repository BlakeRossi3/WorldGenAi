import { Container, Sprite, Texture, type Rectangle } from 'pixi.js';
import type { MapInfo } from '#lib/data/contract.ts';
import { fetchTile } from '#lib/data/tiles.ts';
import { shadeTile } from './terrainShade.ts';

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
 */
export class TileLayer {
	readonly container = new Container({ sortableChildren: true });
	private readonly tiles = new Map<string, Sprite>();
	private readonly pending = new Map<string, AbortController>();

	constructor(
		private readonly seed: number,
		private readonly map: MapInfo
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
		for (const [key, sprite] of this.tiles) {
			const offScreen =
				sprite.x > view.x + view.width ||
				sprite.y > view.y + view.height ||
				sprite.x + sprite.width < view.x ||
				sprite.y + sprite.height < view.y;
			if (sprite.zIndex > z || offScreen) this.remove(key);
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
				const canvas = document.createElement('canvas');
				canvas.width = canvas.height = this.map.tileSize;
				const pixels = shadeTile(
					tile,
					this.map,
					(size / this.map.tileSize) * this.map.kilometresPerUnit * 1000
				);
				canvas
					.getContext('2d')
					?.putImageData(new ImageData(new Uint8ClampedArray(pixels), this.map.tileSize), 0, 0);
				const sprite = new Sprite(Texture.from(canvas));
				sprite.position.set(x * size, y * size);
				sprite.setSize(size);
				sprite.zIndex = z;
				this.container.addChild(sprite);
				this.tiles.set(key, sprite);
			})
			.catch(() => {
				if (this.pending.get(key) === request) this.pending.delete(key);
			});
	}

	private remove(key: string): void {
		this.tiles.get(key)?.destroy({ texture: true, textureSource: true });
		this.tiles.delete(key);
	}
}
