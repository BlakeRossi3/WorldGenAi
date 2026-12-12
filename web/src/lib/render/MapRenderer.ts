import { Application, Container, Graphics } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import type { WorldDocument } from '#lib/data/contract.ts';
import { atlas } from './palette.ts';
import { cellPolygon, uniqueEdges } from './cells.ts';

/**
 * Owns the PixiJS canvas for one world. Layers are separate containers so static terrain can later be baked
 * to a texture while borders, icons and labels redraw on top (docs/STYLE_GUIDE.md, "Rendering").
 */
export class MapRenderer {
	private readonly app = new Application();
	private viewport: Viewport | null = null;
	private resizeObserver: ResizeObserver | null = null;
	private destroyed = false;
	private meshLines: Graphics | null = null;
	private meshVisible = true;

	/** Layer order, bottom to top. Only `terrain` is drawn in M0. */
	readonly layers = {
		terrain: new Container({ label: 'terrain' }),
		borders: new Container({ label: 'borders' }),
		icons: new Container({ label: 'icons' }),
		labels: new Container({ label: 'labels' })
	};

	async mount(host: HTMLElement, world: WorldDocument): Promise<void> {
		await this.app.init({
			background: atlas.sea,
			antialias: true,
			autoDensity: true,
			resolution: Math.min(window.devicePixelRatio || 1, 2),
			resizeTo: host
		});
		// The component may have unmounted while Pixi was initializing.
		if (this.destroyed) {
			this.app.destroy(true);
			return;
		}
		host.appendChild(this.app.canvas);

		const { width, height } = world.map;
		const viewport = new Viewport({
			screenWidth: host.clientWidth,
			screenHeight: host.clientHeight,
			worldWidth: width,
			worldHeight: height,
			events: this.app.renderer.events
		});
		viewport.drag().pinch().wheel({ smooth: 4 }).decelerate({ friction: 0.92 });
		viewport.clampZoom({ minScale: 0.2, maxScale: 12 });
		this.app.stage.addChild(viewport);
		viewport.addChild(
			this.layers.terrain,
			this.layers.borders,
			this.layers.icons,
			this.layers.labels
		);
		this.viewport = viewport;

		this.drawSheet(world);
		this.drawCells(world);
		this.drawMeshEdges(world);
		this.clipToMap(world);
		this.fit();

		this.resizeObserver = new ResizeObserver(() => {
			viewport.resize(host.clientWidth, host.clientHeight, width, height);
		});
		this.resizeObserver.observe(host);
	}

	/** Zooms to show the whole map with a margin. */
	fit(): void {
		const viewport = this.viewport;
		if (!viewport) return;
		const scale =
			0.92 *
			Math.min(
				viewport.screenWidth / viewport.worldWidth,
				viewport.screenHeight / viewport.worldHeight
			);
		viewport.setZoom(scale, true);
		viewport.moveCenter(viewport.worldWidth / 2, viewport.worldHeight / 2);
	}

	/** Shows or hides the Voronoi cell outlines (a debug view until terrain lands). */
	setMeshVisible(visible: boolean): void {
		this.meshVisible = visible;
		if (this.meshLines) this.meshLines.visible = visible;
	}

	destroy(): void {
		this.destroyed = true;
		this.resizeObserver?.disconnect();
		// destroy() before init() finishes would throw; mount() cleans up in that case.
		if (this.viewport) this.app.destroy(true, { children: true });
	}

	private drawSheet(world: WorldDocument): void {
		const { width, height } = world.map;
		const sheet = new Graphics().rect(0, 0, width, height).fill(atlas.parchment);
		this.layers.terrain.addChild(sheet);
	}

	/**
	 * Fills every cell. All cells are parchment until elevation exists (WG-001); `colorOf` is the hook terrain
	 * styling will use. Built as one Graphics so Pixi batches it into a few draw calls.
	 */
	private drawCells(
		world: WorldDocument,
		colorOf: (cell: number) => number = () => atlas.parchment
	): void {
		const cells = new Graphics();
		for (let cell = 0; cell < world.mesh.cellCount; cell++) {
			cells.poly(cellPolygon(world.mesh, cell)).fill(colorOf(cell));
		}
		this.layers.terrain.addChild(cells);
	}

	private drawMeshEdges(world: WorldDocument): void {
		const { vertices } = world.mesh;
		const edges = uniqueEdges(world.mesh);
		const lines = new Graphics();
		for (let i = 0; i < edges.length; i += 2) {
			const a = edges[i] * 2;
			const b = edges[i + 1] * 2;
			lines.moveTo(vertices[a], vertices[a + 1]).lineTo(vertices[b], vertices[b + 1]);
		}
		// pixelLine keeps the debug mesh 1px wide at every zoom level.
		lines.stroke({ width: 1, color: atlas.inkFaded, alpha: 0.4, pixelLine: true });
		lines.visible = this.meshVisible;
		this.meshLines = lines;
		this.layers.terrain.addChild(lines);
	}

	/** Edge cells extend past the map; clip the terrain to the sheet and redraw the frame on top. */
	private clipToMap(world: WorldDocument): void {
		const { width, height } = world.map;
		const mask = new Graphics().rect(0, 0, width, height).fill(0xffffff);
		this.layers.terrain.addChild(mask);
		this.layers.terrain.mask = mask;
		const frame = new Graphics()
			.rect(0, 0, width, height)
			.stroke({ width: 2, color: atlas.ink, alignment: 1 })
			.rect(-8, -8, width + 16, height + 16)
			.stroke({ width: 0.75, color: atlas.inkFaded, alignment: 1 });
		this.viewport?.addChild(frame);
	}
}
