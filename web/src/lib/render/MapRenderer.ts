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
import { loadLava, loadSummits, loadTowns } from '#lib/data/world.ts';
import { Camera } from './camera.ts';
import { cellEdges } from './cells.ts';
import { Controls } from './controls.ts';
import { MapLabels } from './labels.ts';
import { Easel } from './easel.ts';
import { Glow } from './glow.ts';
import { Pace } from './pace.ts';
import { atlas } from './palette.ts';
import { rockTexture } from './rock.ts';
import { Waves } from './sea.ts';
import { airLibrary, lightLibrary, placeLibrary, type Shared } from './space.ts';
import { TileLayer } from './TileLayer.ts';
import { foliageTexture } from './trees.ts';
import { Volcanoes } from './volcanoes.ts';
import { library, tickWater } from './water.ts';
import { weatherTexture } from './weather.ts';

/** Where the camera is: map position (map units), metres per screen pixel, tilt and bearing (degrees). */
export type View = [x: number, y: number, mpp: number, pitch: number, bearing: number];

const DEGREE = Math.PI / 180;
/** Tilt of the 3D button's view. */
const TILTED = 58 * DEGREE;
/** Tilt from which the horizon can show: from a high peak the land's far edge lies well below level. */
const HORIZON = 50 * DEGREE;
/** Milliseconds after the view last changed that it counts as still. */
const STILL = 400;
/** Fewest milliseconds between frames of a still view: 30 a second are plenty for water, and keep a phone cool. */
const RESTING = 30;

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

	/** Draws `world` in `host`, from `view` if given, calling `moved` whenever the camera has moved; until its ground shows. */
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
		const camera = (this.camera = new Camera(metres));
		const uniform = (value: number) => ({ value });
		const shared: Shared = {
			uTime: uniform(0),
			uDrift: uniform(0),
			uFlow: uniform(0),
			uMpp: uniform(1),
			uDist: uniform(1),
			uLift: uniform(1),
			uSharp: uniform(1),
			uRock: { value: null },
			uFoliage: { value: null },
			uWeather: { value: null },
			uSwell: { value: null },
			uChop: { value: null },
			uLava: { value: null },
			uFire: { value: [0, 0, 0] }
		};
		const scene = new Scene();
		const easel = new Easel(renderer);
		const rock = rockTexture(easel);
		const foliage = foliageTexture(easel);
		shared.uRock.value = rock.texture;
		shared.uFoliage.value = foliage.texture;
		const weather = weatherTexture(easel);
		shared.uWeather.value = weather.texture;
		const waves = new Waves(easel, shared);
		const tiles = new TileLayer(world, shared, easel, dpr);
		const table = frame(shared);
		const heaven = sky(shared);
		const lines = (this.lines = meshLines(world, metres));
		lines.visible = showMesh;
		const summits = loadSummits(world.seed);
		const volcanoes = new Volcanoes(world, summits, loadLava(world.seed), shared);
		const glow = new Glow(easel, renderer);
		let glowing = 1;
		scene.add(tiles.group, volcanoes.group, table, heaven, lines);
		const labels = new MapLabels(world, summits, loadTowns(world.seed));
		host.append(renderer.domElement, labels.canvas);
		const meter = new URLSearchParams(location.search).has('fps') ? fpsMeter(host) : null;

		let frameRequest = 0;
		const observer = new ResizeObserver(() => resize());
		const controls = (this.controls = new Controls(camera, host, {
			width: map.width,
			height: map.height,
			nearest: 0.15,
			farthest: 8000
		}));
		this.stop = () => {
			cancelAnimationFrame(frameRequest);
			observer.disconnect();
			controls.destroy();
			tiles.destroy();
			waves.destroy();
			volcanoes.destroy();
			glow.destroy();
			rock.dispose();
			foliage.dispose();
			weather.dispose();
			easel.destroy();
			table.geometry.dispose();
			table.material.dispose();
			heaven.geometry.dispose();
			heaven.material.dispose();
			lines.geometry.dispose();
			renderer.dispose();
			renderer.domElement.remove();
			labels.canvas.remove();
			meter?.remove();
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

		let charted = () => {};
		const ground = new Promise<void>((resolve) => (charted = resolve));
		const pace = new Pace();
		let last = performance.now();
		let changed = last;
		let settled = false;
		let was = '';
		const draw = (now: number) => {
			frameRequest = requestAnimationFrame(draw);
			const still = settled && !controls.busy && now - changed > STILL;
			const ms = Math.max(0, now - last);
			if (still && ms < RESTING) return;
			last = now;
			// A moving view is drawn as sharply as the device keeps up with, a still one always sharply.
			if (!still) pace.frame(ms);
			const ratio = still ? dpr : dpr * pace.scale;
			if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
			const dt = Math.min(0.1, ms / 1000);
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
			tickWater(shared, dt, camera.mpp / ratio);
			shared.uMpp.value = camera.mpp / ratio;
			shared.uSharp.value = ratio / dpr;
			shared.uDist.value = camera.distance;
			shared.uLift.value = camera.lift;
			settled = tiles.update(camera);
			volcanoes.update(camera);
			if (tiles.water) waves.draw();
			host.dataset.settled = String(settled); // for the gallery and benchmarks
			table.material.uniforms.uMap.value = [
				-camera.x * metres,
				-camera.y * metres,
				map.width * metres,
				map.height * metres
			];
			lines.position.set(-camera.x * metres, camera.y * metres, 0);
			heaven.visible = camera.pitch > HORIZON;
			renderer.render(scene, camera.view);
			// The glow goes out on a device that is falling behind.
			glowing += ((pace.scale === 1 ? 1 : 0) - glowing) * (1 - Math.exp(-3 * dt));
			if (glowing > 0.02) glow.draw(glowing);
			if (tiles.charted) {
				charted();
				labels.draw(camera, (x, y) => tiles.heightAt(x, y));
			}
			const view: View = [
				camera.x,
				camera.y,
				camera.mpp,
				camera.pitch / DEGREE,
				camera.bearing / DEGREE
			];
			if (view.join() !== was) {
				was = view.join();
				changed = now;
				moved(view);
			}
			meter?.show(ms, ratio, still, renderer.info.render);
		};
		frameRequest = requestAnimationFrame(draw);
		await ground;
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
${lightLibrary}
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

/** The sky behind everything: the haze of the far ground at the horizon, blue above, and high thin cloud. */
function sky(shared: Shared): Mesh<PlaneGeometry, RawShaderMaterial> {
	const material = new RawShaderMaterial({
		glslVersion: GLSL3,
		vertexShader: /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
out vec3 vRay; // east, south, up
void main() {
	vec3 ray = vec3(position.xy / vec2(projectionMatrix[0][0], projectionMatrix[1][1]), -1.0) * mat3(viewMatrix);
	vRay = vec3(ray.x, -ray.y, ray.z);
	gl_Position = vec4(position.xy, 1.0, 1.0); // farther than all else
}
`,
		fragmentShader: /* glsl */ `
precision highp float;
precision highp int;
in vec3 vRay;
out vec4 outColour;
${library}
void main() {
	vec3 ray = normalize(vRay);
	float up = max(ray.z, 0.0);
	vec3 c = skyTowards(ray);
	vec2 p = ray.xy / (up + 0.06) * vec2(0.5, 1.0) - WIND * uTime * 0.004; // on a layer overhead, drawn out by the wind
	float n = pnoise(p, 512.0) + 0.5 * pnoise(p * 2.0 + 3.0, 512.0) + 0.25 * pnoise(p * 4.0 + 7.0, 512.0);
	c = mix(c, vec3(1.0, 0.99, 0.97), 0.7 * smoothstep(0.0, 0.7, n) * smoothstep(0.02, 0.14, up));
	outColour = vec4(c, 1.0);
}
`,
		uniforms: shared,
		depthWrite: false
	});
	const mesh = new Mesh(new PlaneGeometry(2, 2), material);
	mesh.frustumCulled = false;
	mesh.renderOrder = 0.5; // after the ground, so only what it leaves open is drawn
	return mesh;
}

/** `?fps` in the address: frame rate, resolution and load in a corner of the map (PERF-001). */
function fpsMeter(host: HTMLElement) {
	const box = document.createElement('output');
	box.style.cssText =
		'position:absolute;left:8px;bottom:8px;padding:4px 8px;font:13px monospace;color:#fff;background:#000a;pointer-events:none';
	host.append(box);
	let [frames, time, worst] = [0, 0, 0];
	return {
		show(ms: number, ratio: number, still: boolean, info: { calls: number; triangles: number }) {
			[frames, time, worst] = [frames + 1, time + ms, Math.max(worst, ms)];
			if (time < 500) return;
			const load = `${info.calls} draws, ${Math.round(info.triangles / 1000)}k triangles`;
			box.textContent = `${Math.round((frames * 1000) / time)} fps${still ? ' (resting)' : ''}, worst ${Math.round(worst)} ms, ×${ratio.toFixed(2)}, ${load}`;
			frames = time = worst = 0;
		},
		remove: () => box.remove()
	};
}
