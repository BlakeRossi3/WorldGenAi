import { Application, Container, Graphics } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import type { WorldDocument } from '#lib/data/contract.ts';
import { atlas } from './palette.ts';
import { cellEdges, cellPolygon, edgeKey, noisyShores, riverPaths, smooth } from './cells.ts';

/** Owns the PixiJS canvas for one world: pan/zoom viewport, terrain clipped to the map, and the frame. */
export class MapRenderer {
	private readonly app = new Application();
	private viewport?: Viewport;
	private meshLines?: Graphics;
	private observer?: ResizeObserver;
	private destroyed = false;

	async mount(host: HTMLElement, world: WorldDocument, showMesh: boolean): Promise<void> {
		await this.app.init({
			background: atlas.sea,
			antialias: true,
			autoDensity: true,
			resolution: Math.min(window.devicePixelRatio || 1, 2),
			resizeTo: host
		});
		// The component may have unmounted while Pixi was initializing.
		if (this.destroyed) return this.app.destroy(true);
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
		viewport.addChild(this.terrain(world, showMesh), frame(width, height));
		this.app.stage.addChild(viewport);
		this.viewport = viewport;
		this.fit();

		this.observer = new ResizeObserver(() =>
			viewport.resize(host.clientWidth, host.clientHeight, width, height)
		);
		this.observer.observe(host);
	}

	/** Zooms to show the whole map with a margin. */
	fit(): void {
		const v = this.viewport;
		if (!v) return;
		v.setZoom(0.92 * Math.min(v.screenWidth / v.worldWidth, v.screenHeight / v.worldHeight), true);
		v.moveCenter(v.worldWidth / 2, v.worldHeight / 2);
	}

	/** Shows or hides the Voronoi cell outlines (debug view). */
	setMeshVisible(visible: boolean): void {
		if (this.meshLines) this.meshLines.visible = visible;
	}

	destroy(): void {
		this.destroyed = true;
		this.observer?.disconnect();
		// Destroying before init() finishes would throw; mount() cleans up in that case.
		if (this.viewport) this.app.destroy(true, { children: true });
	}

	/** Land over sea (lakes are the gaps), inked shorelines, rivers, and the optional mesh overlay, clipped to the map. */
	private terrain(world: WorldDocument, showMesh: boolean): Container {
		const { mesh, map } = world;
		const v = mesh.vertices;
		const edges = cellEdges(mesh);
		const shores = noisyShores(mesh, edges);
		const land = new Graphics();
		for (let cell = 0; cell < mesh.cellCount; cell++) {
			if (mesh.water[cell] === 0)
				land.poly(cellPolygon(mesh, cell, shores)).fill(atlas.landform[mesh.landform[cell]]);
		}

		// Shorelines (land next to ocean or lake) follow the same noisy lines as the land fill.
		const shore = new Graphics();
		const lines = new Graphics();
		for (let i = 0; i < edges.length; i += 4) {
			const [a, b] = [Math.min(edges[i], edges[i + 1]), Math.max(edges[i], edges[i + 1])];
			lines.moveTo(v[a * 2], v[a * 2 + 1]).lineTo(v[b * 2], v[b * 2 + 1]);
			const wiggle = shores.get(edgeKey(mesh, a, b));
			if (!wiggle) continue;
			shore.moveTo(v[a * 2], v[a * 2 + 1]);
			for (let j = 0; j < wiggle.length; j += 2) shore.lineTo(wiggle[j], wiggle[j + 1]);
			shore.lineTo(v[b * 2], v[b * 2 + 1]);
		}
		shore.stroke({ width: 1.1, color: atlas.ink, cap: 'round', join: 'round' });
		// pixelLine keeps the overlay 1px wide at every zoom level.
		lines.stroke({ width: 1, color: atlas.inkFaded, alpha: 0.4, pixelLine: true });
		lines.visible = showMesh;
		this.meshLines = lines;

		// Short strokes with interpolated widths make each smoothed river taper continuously.
		const rivers = new Graphics();
		for (const path of riverPaths(mesh, map.riverFlux)) {
			const p = smooth(path);
			for (let i = 0; i + 3 < p.length; i += 3) {
				rivers.moveTo(p[i], p[i + 1]).lineTo(p[i + 3], p[i + 4]);
				rivers.stroke({ width: (p[i + 2] + p[i + 5]) / 2, color: atlas.river, cap: 'round' });
			}
		}

		const mask = new Graphics().rect(0, 0, map.width, map.height).fill(0xffffff);
		const terrain = new Container();
		// Placeholder volcano marks until the M2 icon set: an inked cone, glowing at the top when active.
		const volcanoes = new Graphics();
		for (const { cell, active } of world.volcanoes) {
			const [x, y] = [mesh.sites[cell * 2], mesh.sites[cell * 2 + 1]];
			volcanoes
				.poly([x - 7, y + 5, x - 2, y - 5, x + 2, y - 5, x + 7, y + 5])
				.fill(atlas.landform[3])
				.stroke({ width: 1.2, color: atlas.ink });
			if (active) volcanoes.circle(x, y - 7, 2).fill(atlas.lava);
		}

		terrain.addChild(land, rivers, shore, volcanoes, lines, mask);
		terrain.mask = mask;
		return terrain;
	}
}

/** The simple double rule chosen in STYLE_GUIDE: heavy ink inside, thin faded rule outside. */
function frame(width: number, height: number): Graphics {
	return new Graphics()
		.rect(0, 0, width, height)
		.stroke({ width: 2, color: atlas.ink, alignment: 1 })
		.rect(-8, -8, width + 16, height + 16)
		.stroke({ width: 0.75, color: atlas.inkFaded, alignment: 1 });
}
