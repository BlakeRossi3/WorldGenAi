import { Application, Container, GlProgram, Graphics, type WebGLRenderer } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import type { WorldDocument } from '#lib/data/contract.ts';
import { atlas } from './palette.ts';
import { biomeSymbols, washMesh } from './biomes.ts';
import { MapLabels } from './labels.ts';
import { reliefSymbols } from './relief.ts';
import { cellEdges, cellPolygon, edgeKey, noisyShores, stipple } from './cells.ts';
import { closeUpFade, TileLayer, tileZoom } from './TileLayer.ts';
import { terrainPrograms } from './terrain.ts';
import { treePrograms } from './trees.ts';
import { riverGeometry, riverMeshes, riverPrograms, riverStrips, WaterClock } from './water.ts';

/**
 * Owns the PixiJS canvas for one world: pan/zoom viewport, the atlas terrain, the realistic close-up that fades in as
 * you zoom (terrain tiles and true-width rivers, D-017), and the frame.
 */
export class MapRenderer {
	private readonly app = new Application();
	private viewport?: Viewport;
	private meshLines?: Graphics;
	private tiles?: TileLayer;
	private readonly clock = new WaterClock();
	private frameRequest = 0;
	private refresh = () => {};
	/** Re-plans the view at most once per frame. */
	private readonly schedule = () =>
		(this.frameRequest ||= requestAnimationFrame(() => this.refresh()));
	private observer?: ResizeObserver;
	private destroyed = false;

	async mount(host: HTMLElement, world: WorldDocument, showMesh: boolean): Promise<void> {
		await this.app.init({
			background: atlas.sea,
			antialias: true,
			preference: 'webgl', // the water shaders are GLSL
			autoDensity: true,
			resolution: Math.min(window.devicePixelRatio || 1, 2),
			resizeTo: host
		});
		// The component may have unmounted while Pixi was initializing.
		if (this.destroyed) return this.app.destroy(true);
		host.appendChild(this.app.canvas);
		warmShaders((this.app.renderer as WebGLRenderer).gl);

		const { width, height } = world.map;
		const viewport = new Viewport({
			screenWidth: host.clientWidth,
			screenHeight: host.clientHeight,
			worldWidth: width,
			worldHeight: height,
			events: this.app.renderer.events
		});
		viewport.drag().pinch().wheel({ smooth: 4 }).decelerate({ friction: 0.92 });
		// Down to 15 cm per screen pixel, past the finest tiles: close enough to see each tree's form.
		const map = world.map;
		viewport.clampZoom({ minScale: 0.2, maxScale: (map.kilometresPerUnit * 1000) / 0.15 });
		const atlasTerrain = this.terrain(world, showMesh);
		const closeUp = this.closeUp(world);
		const rivers = closeUp.getChildByLabel('rivers', true) as Container;
		// Pixi draws text with whatever font is ready; wait for the map faces so names aren't set in a fallback.
		await Promise.all(
			['17px "EB Garamond"', 'italic 15px "EB Garamond"'].map((f) => document.fonts.load(f))
		);
		if (this.destroyed) return this.app.destroy(true);
		const labels = new MapLabels(world);
		viewport.addChild(atlasTerrain, closeUp, labels.container, frame(width, height));
		// Only the viewport takes input: no hit-testing of the thousands of shapes and tiles under the pointer.
		viewport.interactiveChildren = false;
		this.app.stage.addChild(viewport);
		this.viewport = viewport;
		this.fit();

		// Water moves while the close-up shows; the clock runs in metres per device pixel.
		const metresPerUnit = map.kilometresPerUnit * 1000;
		this.app.ticker.add((ticker) => {
			if (closeUp.visible)
				this.clock.tick(
					ticker.deltaMS / 1000,
					metresPerUnit / (viewport.scale.x * this.app.renderer.resolution)
				);
		});

		this.refresh = () => {
			this.frameRequest = 0;
			const scale = viewport.scale.x * this.app.renderer.resolution;
			const fade = closeUpFade((map.kilometresPerUnit * 1000) / viewport.scale.x);
			closeUp.alpha = fade;
			closeUp.visible = fade > 0;
			atlasTerrain.visible = fade < 1;
			labels.container.alpha = 1 - fade;
			labels.container.visible = fade < 1;
			if (labels.container.visible) labels.update(viewport.scale.x);
			if (!closeUp.visible) return;
			this.tiles?.update(viewport.getVisibleBounds(), scale);
			rivers.zIndex = 3 * tileZoom(map, scale) + 1; // over this zoom's land, under its water
		};
		viewport.on('moved', this.schedule).on('zoomed', this.schedule);
		this.schedule();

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
		cancelAnimationFrame(this.frameRequest);
		this.tiles?.destroy();
		// Destroying before init() finishes would throw; mount() cleans up in that case.
		if (this.viewport) this.app.destroy(true, { children: true });
	}

	/** Land over sea (lakes are the gaps), inked shorelines, rivers, and the optional mesh overlay, clipped to the map. */
	private terrain(world: WorldDocument, showMesh: boolean): Container {
		const { mesh, map } = world;
		const v = mesh.vertices;
		const edges = cellEdges(mesh);
		const shores = noisyShores(mesh, edges);
		// Land: a smooth wash of biome tints, clipped to the noisy shore.
		const land = new Graphics();
		for (let cell = 0; cell < mesh.cellCount; cell++) {
			if (mesh.water[cell] === 0) land.poly(cellPolygon(mesh, cell, shores)).fill(0xffffff);
		}
		const wash = washMesh(mesh);
		wash.mask = land;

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
		strokeRivers(rivers, world, (strength) => Math.min(3.5, 0.6 * strength), atlas.river);

		// Coral reefs: an engraver's stipple of shoal dots, under the land so the shore stays clean.
		const reefs = new Graphics();
		const dots = stipple(mesh, world.reefs, 2.2);
		for (let i = 0; i < dots.length; i += 2) reefs.circle(dots[i], dots[i + 1], 0.4);
		reefs.fill({ color: atlas.inkFaded, alpha: 0.75 });

		const mask = new Graphics().rect(0, 0, map.width, map.height).fill(0xffffff);
		const terrain = new Container();
		terrain.addChild(
			reefs,
			wash,
			land,
			biomeSymbols(mesh),
			rivers,
			shore,
			reliefSymbols(world),
			lines,
			mask
		);
		terrain.mask = mask;
		return terrain;
	}

	/** Streamed terrain tiles under true-width rivers, clipped to the map. */
	private closeUp(world: WorldDocument): Container {
		this.tiles = new TileLayer(world.seed, world.map, this.clock, this.schedule);
		const closeUp = new Container();
		const mask = new Graphics().rect(0, 0, world.map.width, world.map.height).fill(0xffffff);
		// Rivers: animated strips at true width (never thinner than a few pixels), built once.
		const metresPerUnit = world.map.kilometresPerUnit * 1000;
		const strips = riverGeometry(riverStrips(world.rivers, metresPerUnit));
		const rivers = new Container({ label: 'rivers' });
		rivers.addChild(...riverMeshes(this.clock, strips, metresPerUnit));
		this.tiles.container.addChild(rivers);
		closeUp.addChild(this.tiles.container, mask);
		closeUp.mask = mask;
		return closeUp;
	}
}

/**
 * Starts linking the close-up's shaders in the background (KHR_parallel_shader_compile), from the very sources Pixi
 * will link, so the browser's program cache holds them by the first zoom-in and Pixi's own (blocking) link takes
 * milliseconds instead of a frozen second (ZOOM-012). Never waits; does nothing where the extension is missing.
 */
function warmShaders(gl: WebGL2RenderingContext): void {
	if (!gl.getExtension('KHR_parallel_shader_compile')) return;
	// In the order the close-up first needs them.
	const [land, water] = terrainPrograms;
	for (const options of [land, ...riverPrograms, water, ...treePrograms]) {
		const { vertex, fragment } = GlProgram.from(options);
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment]
		] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, source!);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
		}
		gl.linkProgram(program);
	}
}

/** Rivers as short strokes with interpolated widths, so each course tapers continuously. */
function strokeRivers(
	g: Graphics,
	world: WorldDocument,
	width: (strength: number) => number,
	color: number
): void {
	// One point a bend (six per wavelength in the export): meanders are under a pixel at atlas scale.
	const step = 6 * 3;
	for (const { points: p } of world.rivers) {
		for (let i = 0; i + 3 < p.length; i += step) {
			const j = Math.min(i + step, p.length - 3);
			g.moveTo(p[i], p[i + 1]).lineTo(p[j], p[j + 1]);
			g.stroke({ width: width((p[i + 2] + p[j + 2]) / 2), color, cap: 'round' });
		}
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
