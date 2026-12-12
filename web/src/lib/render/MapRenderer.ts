import { Application, Container, Graphics } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import type { WorldDocument } from '#lib/data/contract.ts';
import { atlas } from './palette';

/**
 * Owns the PixiJS canvas for one world. Layers are separate containers so static terrain can later be baked
 * to a texture while borders, icons and labels redraw on top (docs/STYLE_GUIDE.md, "Rendering").
 */
export class MapRenderer {
	private readonly app = new Application();
	private viewport: Viewport | null = null;
	private resizeObserver: ResizeObserver | null = null;
	private destroyed = false;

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
		this.drawPoints(world);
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

	destroy(): void {
		this.destroyed = true;
		this.resizeObserver?.disconnect();
		// destroy() before init() finishes would throw; mount() cleans up in that case.
		if (this.viewport) this.app.destroy(true, { children: true });
	}

	private drawSheet(world: WorldDocument): void {
		const { width, height } = world.map;
		const sheet = new Graphics()
			.rect(0, 0, width, height)
			.fill(atlas.parchment)
			.rect(0, 0, width, height)
			.stroke({ width: 2, color: atlas.ink, alignment: 1 })
			.rect(-8, -8, width + 16, height + 16)
			.stroke({ width: 0.75, color: atlas.inkFaded, alignment: 1 });
		this.layers.terrain.addChild(sheet);
	}

	/** M0 smoke test: one dot per mesh site. Replaced by Voronoi cells in M1. */
	private drawPoints(world: WorldDocument): void {
		const { xy } = world.points;
		const dots = new Graphics();
		const radius = Math.max(0.6, world.map.spacing * 0.14);
		for (let i = 0; i < xy.length; i += 2) {
			dots.circle(xy[i], xy[i + 1], radius);
		}
		dots.fill({ color: atlas.ink, alpha: 0.75 });
		this.layers.terrain.addChild(dots);
	}
}
