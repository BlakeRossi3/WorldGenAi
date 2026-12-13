import { Application, Container, GlProgram, Graphics, type WebGLRenderer } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import type { WorldDocument } from '#lib/data/contract.ts';
import { atlas } from './palette.ts';
import { MapLabels } from './labels.ts';
import { cellEdges } from './cells.ts';
import { TileLayer, tileZoom } from './TileLayer.ts';
import { terrainPrograms } from './terrain.ts';
import { treePrograms } from './trees.ts';
import { riverGeometry, riverMeshes, riverPrograms, riverStrips, WaterClock } from './water.ts';

/**
 * Owns the PixiJS canvas for one world: the pan/zoom viewport over one picture at every zoom (RENDER-010): streamed
 * terrain tiles and true-width rivers (D-017, D-024), with names, the optional cell mesh and the frame over them.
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
		const terrain = this.terrain(world);
		const rivers = terrain.getChildByLabel('rivers', true) as Container;
		this.meshLines = meshLines(world);
		this.meshLines.visible = showMesh;
		// Pixi draws text with whatever font is ready; wait for the map faces so names aren't set in a fallback.
		await Promise.all(
			['17px "EB Garamond"', 'italic 15px "EB Garamond"'].map((f) => document.fonts.load(f))
		);
		if (this.destroyed) return this.app.destroy(true);
		const labels = new MapLabels(world);
		viewport.addChild(terrain, this.meshLines, labels.container, frame(width, height));
		// Only the viewport takes input: no hit-testing of the thousands of shapes and tiles under the pointer.
		viewport.interactiveChildren = false;
		this.app.stage.addChild(viewport);
		this.viewport = viewport;
		this.fit();

		// Water moves; the clock runs in metres per device pixel.
		const metresPerUnit = map.kilometresPerUnit * 1000;
		this.app.ticker.add((ticker) =>
			this.clock.tick(
				ticker.deltaMS / 1000,
				metresPerUnit / (viewport.scale.x * this.app.renderer.resolution)
			)
		);

		this.refresh = () => {
			this.frameRequest = 0;
			const scale = viewport.scale.x * this.app.renderer.resolution;
			labels.update(viewport.scale.x);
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

	/** Streamed terrain tiles under true-width rivers, clipped to the map. */
	private terrain(world: WorldDocument): Container {
		this.tiles = new TileLayer(world, this.clock, this.schedule);
		const terrain = new Container();
		const mask = new Graphics().rect(0, 0, world.map.width, world.map.height).fill(0xffffff);
		// Rivers: animated strips at true width (never thinner than a few pixels), built once.
		const metresPerUnit = world.map.kilometresPerUnit * 1000;
		const strips = riverGeometry(riverStrips(world.rivers, metresPerUnit));
		const rivers = new Container({ label: 'rivers' });
		rivers.addChild(...riverMeshes(this.clock, strips, metresPerUnit));
		this.tiles.container.addChild(rivers);
		terrain.addChild(this.tiles.container, mask);
		terrain.mask = mask;
		return terrain;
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

/** The Voronoi cell outlines (debug view), one pixel wide at every zoom. */
function meshLines({ mesh }: WorldDocument): Graphics {
	const v = mesh.vertices;
	const edges = cellEdges(mesh);
	const lines = new Graphics();
	for (let i = 0; i < edges.length; i += 4)
		lines
			.moveTo(v[edges[i] * 2], v[edges[i] * 2 + 1])
			.lineTo(v[edges[i + 1] * 2], v[edges[i + 1] * 2 + 1]);
	return lines.stroke({ width: 1, color: atlas.inkFaded, alpha: 0.4, pixelLine: true });
}

/** The simple double rule chosen in STYLE_GUIDE: heavy ink inside, thin faded rule outside. */
function frame(width: number, height: number): Graphics {
	return new Graphics()
		.rect(0, 0, width, height)
		.stroke({ width: 2, color: atlas.ink, alignment: 1 })
		.rect(-8, -8, width + 16, height + 16)
		.stroke({ width: 0.75, color: atlas.inkFaded, alignment: 1 });
}
