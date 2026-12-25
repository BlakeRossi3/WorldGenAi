import {
	BufferGeometry,
	Float32BufferAttribute,
	GLSL3,
	LineBasicMaterial,
	LineSegments,
	Mesh,
	PlaneGeometry,
	RawShaderMaterial,
	Scene,
	WebGLRenderer
} from 'three';
import type { WorldDocument } from '#lib/data/contract.ts';
import { Camera } from './camera.ts';
import { cellEdges } from './cells.ts';
import { Controls } from './controls.ts';
import { MapLabels } from './labels.ts';
import { atlas } from './palette.ts';
import { airLibrary, placeLibrary, type Shared } from './space.ts';
import { TileLayer } from './TileLayer.ts';
import { tickWater } from './water.ts';

/** Where the camera is: map position (map units), metres per screen pixel, tilt and bearing (degrees). */
export type View = [x: number, y: number, mpp: number, pitch: number, bearing: number];

const DEGREE = Math.PI / 180;
/** Tilt of the 3D button's view. */
const TILTED = 58 * DEGREE;

/**
 * Draws one world: one picture at every zoom (RENDER-010) from any side (D-033), of streamed ground, rivers, sea and
 * trees (TileLayer), with names, the optional cell mesh and the frame over them.
 */
export class MapRenderer {
	private camera?: Camera;
	private controls?: Controls;
	private lines?: LineSegments;
	private stop = () => {};
	private destroyed = false;

	/** Draws `world` in `host`, from `view` if given, calling `moved` whenever the camera has moved. */
	async mount(
		host: HTMLElement,
		world: WorldDocument,
		showMesh: boolean,
		view: View | null,
		moved: (view: View) => void
	): Promise<void> {
		const { map } = world;
		const metres = map.kilometresPerUnit * 1000;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
		renderer.setPixelRatio(dpr);
		renderer.setClearColor(0xc9d5d9); // the haze the far ground fades into
		const camera = (this.camera = new Camera(metres));
		const uniform = (value: number) => ({ value });
		const shared: Shared = {
			uTime: uniform(0),
			uDrift: uniform(0),
			uFlow: uniform(0),
			uMpp: uniform(1),
			uDist: uniform(1),
			uLift: uniform(1)
		};
		const scene = new Scene();
		const tiles = new TileLayer(world, shared, renderer, dpr);
		const table = frame(shared);
		const lines = (this.lines = meshLines(world, metres));
		lines.visible = showMesh;
		scene.add(tiles.group, table, lines);
		const labels = new MapLabels(world);
		host.append(renderer.domElement, labels.canvas);

		let frameRequest = 0;
		const observer = new ResizeObserver(() => resize());
		const controls = (this.controls = new Controls(camera, host, {
			width: map.width,
			height: map.height,
			nearest: 0.15,
			farthest: 5000
		}));
		this.stop = () => {
			cancelAnimationFrame(frameRequest);
			observer.disconnect();
			controls.destroy();
			tiles.destroy();
			table.geometry.dispose();
			table.material.dispose();
			lines.geometry.dispose();
			renderer.dispose();
			renderer.domElement.remove();
			labels.canvas.remove();
		};
		const resize = () => {
			[camera.width, camera.height] = [host.clientWidth, host.clientHeight];
			renderer.setSize(camera.width, camera.height);
			labels.resize(camera.width, camera.height, dpr);
		};
		resize();
		observer.observe(host);
		if (view) {
			[camera.x, camera.y, camera.mpp] = view;
			[camera.pitch, camera.bearing] = [view[3] * DEGREE, view[4] * DEGREE];
		} else Object.assign(camera, this.whole());
		camera.update();

		// Names wait for the map faces, so they aren't set in a fallback; the ground for its shaders, linked in parallel
		// where the browser can (ZOOM-012).
		await Promise.all([
			renderer.compileAsync(scene, camera.view),
			...['17px "EB Garamond"', 'italic 15px "EB Garamond"'].map((f) => document.fonts.load(f))
		]);
		if (this.destroyed) return;

		let last = performance.now();
		const draw = (now: number) => {
			frameRequest = requestAnimationFrame(draw);
			const dt = Math.min(0.1, Math.max(0, now - last) / 1000);
			last = now;
			controls.tick(dt);
			// Stand on the ground looked at, and never inside a mountain behind the eye.
			const eye = camera.view.position;
			const behind = tiles.heightAt(camera.x + eye.x / metres, camera.y - eye.y / metres);
			const stand = Math.max(
				tiles.heightAt(camera.x, camera.y) * camera.lift,
				behind * camera.lift - camera.distance * (Math.cos(camera.pitch) - 0.15)
			);
			camera.ground += (stand - camera.ground) * (camera.ground ? 1 - Math.exp(-dt * 8) : 1);
			camera.update();
			tickWater(shared, dt, camera.mpp / dpr);
			shared.uMpp.value = camera.mpp / dpr;
			shared.uDist.value = camera.distance;
			shared.uLift.value = camera.lift;
			host.dataset.settled = String(tiles.update(camera)); // for the gallery and benchmarks
			table.material.uniforms.uMap.value = [
				-camera.x * metres,
				-camera.y * metres,
				map.width * metres,
				map.height * metres
			];
			lines.position.set(-camera.x * metres, camera.y * metres, 0);
			renderer.render(scene, camera.view);
			(window as any).__info = () => ({ ...renderer.info.render, ...renderer.info.memory, ground: camera.ground, eye: camera.view.position.toArray(), behind: camera.lift*tiles.heightAt(camera.x + camera.view.position.x / metres, camera.y - camera.view.position.y / metres), w: (window as any).__w });
			labels.draw(camera, (x, y) => tiles.heightAt(x, y));
			moved([camera.x, camera.y, camera.mpp, camera.pitch / DEGREE, camera.bearing / DEGREE]);
		};
		frameRequest = requestAnimationFrame(draw);
	}

	/** Zooms to show the whole map from straight above, north up, with a margin. */
	fit(): void {
		this.controls?.flyTo(this.whole());
	}

	/** Tilts the view to look across the land, or back to straight down. */
	tilt(): void {
		this.controls?.flyTo({ pitch: this.camera!.pitch > 0.1 ? 0 : TILTED });
	}

	/** Turns north up again. */
	north(): void {
		this.controls?.flyTo({ bearing: 0 });
	}

	/** Shows or hides the Voronoi cell outlines (debug view). */
	setMeshVisible(visible: boolean): void {
		if (this.lines) this.lines.visible = visible;
	}

	destroy(): void {
		this.destroyed = true;
		this.stop();
	}

	private whole() {
		const { limits } = this.controls!;
		const { width, height } = this.camera!;
		const units = Math.max(limits.width / width, limits.height / height) / 0.92;
		return {
			x: limits.width / 2,
			y: limits.height / 2,
			mpp: units * this.camera!.metresPerUnit,
			pitch: 0,
			bearing: 0
		};
	}
}

/** The Voronoi cell outlines (debug view), one pixel wide at every zoom. */
function meshLines({ mesh }: WorldDocument, metres: number): LineSegments {
	const edges = cellEdges(mesh);
	const position: number[] = [];
	for (let i = 0; i < edges.length; i += 4)
		for (const v of [edges[i], edges[i + 1]])
			position.push(mesh.vertices[v * 2] * metres, -mesh.vertices[v * 2 + 1] * metres, 0);
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
	const lines = new LineSegments(
		geometry,
		new LineBasicMaterial({
			color: atlas.inkFaded,
			transparent: true,
			opacity: 0.4,
			depthTest: false
		})
	);
	lines.renderOrder = 5;
	lines.frustumCulled = false;
	return lines;
}

/** The table the map lies on, with the double rule chosen in STYLE_GUIDE: heavy ink inside, thin faded rule outside. */
function frame(shared: Shared): Mesh<PlaneGeometry, RawShaderMaterial> {
	const colour = (c: number) =>
		`vec3(${[16, 8, 0].map((s) => (((c >> s) & 255) / 255).toFixed(4)).join(', ')})`;
	const material = new RawShaderMaterial({
		glslVersion: GLSL3,
		vertexShader: /* glsl */ `
precision highp float;
in vec3 position; // -0.5 to 0.5
uniform vec4 uMap; // the map: west and north edge, metres from the point looked at; width, height
out vec2 vOut;
${placeLibrary}
void main() {
	vOut = position.xy * uMap.zw * 9.0; // from the map's middle
	gl_Position = place(uMap.xy + 0.5 * uMap.zw + vOut, 0.0);
}
`,
		fragmentShader: /* glsl */ `
precision highp float;
in vec2 vOut;
out vec4 outColour;
uniform vec4 uMap;
uniform float uMpp;
${airLibrary}
float rule(float d, float width) { return clamp(0.5 * width - abs(d) + 0.5, 0.0, 1.0); }
void main() {
	vec2 q = abs(vOut) - 0.5 * uMap.zw;
	float px = max(fwidth(q.x), fwidth(q.y));
	float d = max(q.x, q.y); // metres outside the map
	if (d < 0.0) discard;
	vec3 c = ${colour(atlas.sea)};
	c = mix(c, ${colour(atlas.ink)}, rule(d / px - 1.5, 3.0));
	c = mix(c, ${colour(atlas.inkFaded)}, rule(d / px - 10.0, 1.5) * step(px, 0.02 * uMap.z));
	outColour = vec4(air(c, uMpp), 1.0);
}
`,
		uniforms: { ...shared, uMap: { value: [0, 0, 1, 1] } },
		side: 2
	});
	const table = new Mesh(new PlaneGeometry(1, 1), material);
	table.frustumCulled = false;
	return table;
}
