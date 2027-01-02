import {
	BufferGeometry,
	DataTexture,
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
import { customsOf } from '#lib/data/customs.ts';
import type { History, Moment } from '#lib/data/history.ts';
import { loadLava, loadSummits, loadTowns } from '#lib/data/world.ts';
import { Armies } from './army.ts';
import { Battles } from './battle.ts';
import { Camera } from './camera.ts';
import { cellEdges } from './cells.ts';
import { puffTexture } from './clouds.ts';
import { Controls } from './controls.ts';
import { MapLabels } from './labels.ts';
import { colour } from './life.ts';
import { Easel, uNoise } from './easel.ts';
import { Finish } from './finish.ts';
import { YEARS } from './oxbows.ts';
import { Pace } from './pace.ts';
import { atlas } from './palette.ts';
import { snowline } from './prepare.ts';
import { Realms } from './realms.ts';
import { rockTexture } from './rock.ts';
import { Waves } from './sea.ts';
import { SEASONS, type Season } from './seasons.ts';
import { Snowfall } from './snowfall.ts';
import { airLibrary, lightLibrary, placeLibrary, sunAt, type Shared } from './space.ts';
import { Sun } from './sun.ts';
import { TileLayer } from './TileLayer.ts';
import { scans } from './scans.ts';
import { foliageTexture } from './trees.ts';
import { Trade } from './trade.ts';
import { Volcanoes } from './volcanoes.ts';
import { CANAL, ROAD } from './layouts.ts';
import { besieged, turnOf, Works } from './works.ts';
import { Lakes } from './lakes.ts';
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
/** Seconds from day to night, or back: when asked for, and as the day goes by. */
const [NIGHTFALL, HALF_DAY] = [5, 90];
const TOUCH = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
/** Pixels drawn for one of the page's, at most: a phone has more than the eye can tell apart, and gets hot (PERF-008). */
const SHARPEST = TOUCH ? 1.5 : 2;
/**
 * Fewest milliseconds between frames of a still view: while tiles arrive, once they have, where nothing is near enough
 * to be seen walking, and behind a menu.
 */
const [ARRIVING, RESTING, FAR_OFF, COVERED] = [30, TOUCH ? 45 : 30, TOUCH ? 90 : 30, 400];
/** Metres a pixel below which photos of the ground, walls and leaves show: from there on they are loaded. */
const PHOTOS = 40;
/** Metres a pixel from which nobody is seen walking. */
const WALKING = 20;
/** How far across a cell is, map units. */
const CELL = 12;
/** How far from a holy place pilgrims stand out on the roads, map units. */
const WALK = 60;
/** Undyed wool. */
const WOOL = [0.55, 0.48, 0.39];

/**
 * Draws one world: one picture at every zoom (RENDER-010) from any side (D-033), of streamed ground, rivers, sea and
 * trees (TileLayer), with names, the optional cell mesh and the frame over them.
 */
export class MapRenderer {
	private camera?: Camera;
	private controls?: Controls;
	private lines?: LineSegments;
	private tiles?: TileLayer;
	private realms?: Realms;
	private labels?: MapLabels;
	private volcanoes?: Volcanoes;
	private works?: Works;
	private armies?: Armies;
	private battles?: Battles;
	private lakes?: Lakes;
	private trade?: Trade;
	private uniforms?: Shared;
	private told?: [History, Moment];
	/** Whether the year has moved since shadows were drawn. */
	private moved = false;
	/** Takes the next picture drawn, if one was asked for. */
	private taken?: (picture: HTMLCanvasElement) => void;
	private stop = () => {};
	private destroyed = false;
	/** The hour it is becoming: 0 day, 0.5 dusk, 1 night, 1.5 dawn; and whether the day goes by itself. */
	hour = 0;
	passing = false;
	season: Season = 'summer';
	/** Whether to draw less, so that a phone stays cool. */
	saving = false;
	/** Whether names are written on it. */
	names = true;
	/** How many of its pixels lie under something. */
	private hidden = { left: 0, top: 100, below: 105 };
	/** Whether a menu hides it. */
	covered = false;
	/** Whether all there is to see has arrived. */
	settled = false;

	/** Draws `world` in `host`, from `view` if given, calling `moved` whenever the camera has moved; until its ground shows. */
	async mount(
		host: HTMLElement,
		world: WorldDocument,
		view: View | null,
		moved: (view: View) => void
	): Promise<void> {
		const { map } = world;
		const metres = map.kilometresPerUnit * 1000;
		const dpr = Math.min(window.devicePixelRatio || 1, SHARPEST);
		const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
		renderer.setPixelRatio(dpr);
		renderer.info.autoReset = false; // a frame is drawn in many goes
		const camera = (this.camera = new Camera(metres));
		const uniform = (value: number) => ({ value });
		// Until its history is there, the land is full.
		const whole = new DataTexture(new Uint8Array(4).fill(255), 1, 1);
		whole.needsUpdate = true;
		const shared: Shared = {
			uNoise,
			uTime: uniform(0),
			uDrift: uniform(0),
			uNight: uniform(0),
			uDawn: uniform(0),
			uSun: { value: sunAt(0) },
			uFlow: uniform(0),
			uMpp: uniform(1),
			uDist: uniform(1),
			uLift: uniform(1),
			uSharp: uniform(1),
			uRock: { value: null },
			uScan: { value: null },
			uBoughs: { value: null },
			uGrass: { value: null },
			uRelief: { value: null },
			uFoliage: { value: null },
			uWeather: { value: null },
			uPuffs: { value: null },
			uSwell: { value: null },
			uChop: { value: null },
			uLava: { value: null },
			uFire: { value: [0, 0, 0] },
			uFlame: { value: [0, 0] },
			uLakes: { value: new Array<number>(8).fill(0) },
			uDams: { value: new Array<number>(8).fill(0) },
			uWorks: { value: new Array<number>(12).fill(0) },
			uPit: { value: [0, 0, 1, 0] },
			uPitSize: { value: [0, 0, 0] },
			uPitStone: { value: [0, 0] },
			uSeason: { value: SEASONS.summer },
			uRealms: { value: null },
			uHistory: uniform(0),
			uRealm: uniform(1),
			uWorld: { value: [map.width, map.height] },
			uYear: uniform(YEARS),
			uPast: { value: whole },
			uBefore: { value: whole },
			uOnce: { value: null },
			uBounds: { value: [map.width * metres, map.height * metres] },
			uDyes: { value: [...WOOL, ...WOOL] },
			uMotif: uniform(0),
			uHere: { value: [0, 0, 0, 0] },
			uWalled: uniform(1),
			uCast: { value: [0, 0, 0, 0] }
		};
		this.uniforms = shared;
		const scene = new Scene();
		const easel = new Easel(renderer);
		const rock = rockTexture(easel);
		const photos = scans(easel, shared);
		const foliage = foliageTexture(easel);
		shared.uRock.value = rock.texture;
		shared.uFoliage.value = foliage.texture;
		const weather = weatherTexture(easel);
		shared.uWeather.value = weather.texture;
		const puffs = puffTexture(easel);
		shared.uPuffs.value = puffs.texture;
		const waves = new Waves(easel, shared);
		const realms = (this.realms = new Realms(world, easel));
		shared.uRealms.value = realms.texture.texture;
		const tiles = (this.tiles = new TileLayer(world, shared, easel, realms, dpr));
		const table = frame(shared);
		const heaven = sky(shared);
		const lines = (this.lines = meshLines(world, metres));
		lines.visible = false;
		const summits = loadSummits(world.seed);
		const volcanoes = (this.volcanoes = new Volcanoes(
			world,
			summits,
			loadLava(world.seed),
			shared
		));
		const works = (this.works = new Works(world, shared, (x, y) => tiles.heightAt(x, y)));
		const armies = (this.armies = new Armies(world, shared, (x, y) => tiles.heightAt(x, y)));
		const battles = (this.battles = new Battles(world, shared, works.sites, (x, y) =>
			tiles.heightAt(x, y)
		));
		const lakes = (this.lakes = new Lakes(world, shared));
		const trade = (this.trade = new Trade(world, shared, dpr));
		const snowfall = new Snowfall(shared);
		const sun = new Sun(renderer, scene, shared);
		const finish = new Finish(easel, renderer, shared, sun.uniforms);
		let glowing = 1;
		scene.add(
			tiles.group,
			works.group,
			armies.group,
			battles.group,
			lakes.group,
			trade.group,
			volcanoes.group,
			table,
			heaven,
			snowfall.points,
			lines
		);
		const labels = (this.labels = new MapLabels(
			world,
			summits,
			loadTowns(world.seed),
			works.sites,
			armies
		));
		host.append(renderer.domElement, labels.canvas);
		const meter = new URLSearchParams(location.search).has('fps') ? fpsMeter(host) : null;

		let frameRequest = 0;
		const observer = new ResizeObserver(() => resize());
		const controls = (this.controls = new Controls(camera, host, {
			width: map.width,
			height: map.height,
			nearest: 0.08,
			farthest: 8000
		}));
		controls.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		this.stop = () => {
			cancelAnimationFrame(frameRequest);
			observer.disconnect();
			controls.destroy();
			tiles.destroy();
			waves.destroy();
			realms.destroy();
			whole.dispose();
			volcanoes.destroy();
			works.destroy();
			armies.destroy();
			battles.destroy();
			lakes.destroy();
			trade.destroy();
			sun.destroy();
			finish.destroy();
			rock.dispose();
			photos.destroy();
			foliage.dispose();
			weather.dispose();
			puffs.dispose();
			easel.destroy();
			table.geometry.dispose();
			table.material.dispose();
			heaven.geometry.dispose();
			heaven.material.dispose();
			snowfall.points.geometry.dispose();
			snowfall.points.material.dispose();
			lines.geometry.dispose();
			renderer.dispose();
			renderer.domElement.remove();
			labels.canvas.remove();
			meter?.remove();
		};
		const resize = () => {
			[camera.width, camera.height] = [host.clientWidth, host.clientHeight];
			renderer.setSize(camera.width, camera.height);
			labels.resize(camera.width, camera.height, Math.min(window.devicePixelRatio || 1, 2));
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
		let clock = this.hour;
		let changed = last;
		let settled = false;
		let [shaded, calm] = [0, false];
		let was = '';
		const draw = (now: number) => {
			frameRequest = requestAnimationFrame(draw);
			renderer.info.reset();
			const still = !controls.busy && now - changed > STILL;
			const rest = this.covered
				? COVERED
				: !settled
					? ARRIVING
					: camera.mpp > WALKING
						? FAR_OFF
						: RESTING;
			const ms = Math.max(0, now - last);
			if (ms < (still ? rest : this.saving ? 30 : 0)) return;
			last = now;
			// A moving view is drawn as sharply as the device keeps up with, a still one always sharply.
			if (!still && !this.saving) pace.frame(ms);
			const ratio = dpr * (this.saving ? 0.6 : still ? 1 : pace.scale);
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
			clock = this.passing
				? (clock + dt / HALF_DAY) % 2
				: (clock + Math.min(dt / NIGHTFALL, (this.hour - clock + 2) % 2)) % 2;
			const night = Math.min(clock, 2 - clock);
			shared.uNight.value = night;
			shared.uDawn.value = Math.max(0, 1 - Math.abs(2 * clock - 3));
			shared.uSun.value = sunAt(night);
			shared.uSeason.value = SEASONS[this.season];
			tickWater(shared, dt, camera.mpp / ratio);
			shared.uMpp.value = camera.mpp / ratio;
			shared.uSharp.value = ratio / dpr;
			shared.uDist.value = camera.distance;
			shared.uLift.value = camera.lift;
			this.local(world, camera);
			if (Math.min(camera.mpp, controls.aim?.mpp ?? Infinity) < PHOTOS) photos.load();
			realms.update(dt);
			settled = tiles.update(camera, controls.aim);
			volcanoes.update(camera);
			works.update(camera, settled);
			armies.update(camera, settled);
			battles.update(camera);
			lakes.update(camera, settled, dt);
			trade.update(camera, dt);
			snowfall.update(
				camera,
				this.season,
				tiles.heightAt(camera.x, camera.y),
				snowline(map, camera.y),
				camera.height * ratio
			);
			if (tiles.water) waves.draw();
			this.settled = settled && works.settled;
			host.dataset.settled = String(this.settled); // for the gallery and benchmarks
			table.material.uniforms.uMap.value = [
				-camera.x * metres,
				-camera.y * metres,
				map.width * metres,
				map.height * metres
			];
			lines.position.set(-camera.x * metres, camera.y * metres, 0);
			heaven.visible = camera.pitch > HORIZON;
			// While tiles arrive or the year moves, shadows follow a few times a second.
			const stale = this.moved || (!settled && now - shaded > 300) || settled !== calm;
			if (stale) [this.moved, shaded, calm] = [false, now, settled];
			sun.draw(camera, stale);
			// The glow goes out on a device that is falling behind.
			glowing += ((pace.scale === 1 ? 1 : 0) - glowing) * (1 - Math.exp(-3 * dt));
			finish.draw(scene, camera, ratio / dpr, glowing);
			if (tiles.charted) {
				charted();
				labels.canvas.hidden = !this.names;
				labels.draw(camera, night, (x, y) => tiles.heightAt(x, y));
			}
			// Read before the browser takes the picture away.
			this.taken?.(portrait(renderer.domElement, ...(this.names ? [labels.canvas] : [])));
			this.taken = undefined;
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

	/** Shows whose land it was, who lived there and what woods stood, at one moment of `history`. */
	tell(history: History, now: Moment): void {
		this.told = [history, now];
		this.moved = true;
		this.armies?.tell(history, now);
		this.battles?.tell(history, now);
		this.labels?.tell(history, now);
		this.volcanoes?.tell(history, now.year);
		this.works?.tell(history, now);
		this.lakes?.tell(history, now.year);
		this.trade?.tell(history, now.year);
		if (!this.realms || !this.uniforms) return;
		this.realms.show(history, now);
		if (this.tiles) [this.tiles.reach, this.tiles.shown] = [now.deltas, now.year];
		const { uPast, uBefore, uOnce } = this.uniforms;
		[uPast.value, uBefore.value, uOnce.value] = this.realms.past.textures;
		this.uniforms.uYear.value = now.year;
		this.uniforms.uHistory.value = 1;
	}

	/** What sets apart the place looked at: the dyes and pattern of its people, and uHere. Whether its coal is dug hangs on who buys it, not on what is there. */
	private local({ map, mesh }: WorldDocument, { x, y, mpp }: Camera): void {
		if (!this.told || !this.realms || !this.uniforms || mpp > 10) return;
		const [history, { folk, realm, year }] = this.told;
		const { doc } = history;
		const far = ({ cell }: { cell: number }) =>
			Math.hypot(mesh.sites[2 * cell] - x, mesh.sites[2 * cell + 1] - y);
		const seams = doc.mines.filter((m) => m.metal === 3 && far(m) < CELL);
		const nearest = Math.min(...seams.map(far));
		const dug = seams.some((m) => far(m) === nearest && m.opened <= year && year <= m.closed);
		const cell = this.realms.cells[Math.floor(y) * map.width + Math.floor(x)];
		const built = doc.monuments.filter((m) => m.year <= year);
		const paved = built.some((m) => m.what === ROAD && m.realm === realm[cell]);
		const watered = built.some((m) => m.what === CANAL && far(m) < 1.6 * CELL);
		const pilgrims = doc.faiths.map(
			(f) => Math.sqrt(history.pilgrims(f, year) / 50000) * (1 - far(f) / WALK)
		);
		const siege = doc.disasters.some((d) => besieged(history, d, year) && far(d) < CELL);
		const others = siege ? 2 : Math.max(0, ...pilgrims);
		this.uniforms.uHere.value = [+dug, +paved, +watered, others];
		const [, since, seat] = [...history.walls]
			.map(([cell, since]) => [far({ cell }), since, cell])
			.reduce((a, b) => (b[0] < a[0] ? b : a), [1.6 * CELL, Infinity, 0]);
		const grown = this.realms.town(mesh.sites[2 * seat], mesh.sites[2 * seat + 1]);
		this.uniforms.uWalled.value = since > year ? 0 : grown > 0.55 && grown < 0.7 ? 2 : 1; // (buildings.ts)
		// A town by the water may stand where no one is counted: its people are those of the nearest cell that has any.
		const nearer = (best: number, folk: number, c: number) =>
			folk >= 0 && (best < 0 || far({ cell: c }) < far({ cell: best })) ? c : best;
		const who = folk[folk[cell] < 0 ? folk.reduce(nearer, -1) : cell];
		const customs = doc.folks[who] && customsOf(doc, mesh, who);
		this.uniforms.uDyes.value = customs ? customs.dyes.flatMap(colour) : [...WOOL, ...WOOL];
		this.uniforms.uMotif.value = customs?.motif ?? 0;
	}

	/** Says how many pixels of the map something lies over, at its left, above and below; the whole map, if that is what is shown, moves to what is left. */
	hide(hidden: MapRenderer['hidden']): void {
		const whole = this.camera!.mpp > 0.98 * this.whole().mpp;
		this.hidden = hidden;
		if (whole) this.fit();
	}

	/** Flies to map point (x, y), in the middle of what isn't hidden: close enough to see the country around it, or as close as `mpp` metres a pixel, looking across. */
	visit(x: number, y: number, mpp = 0): void {
		const { left, top, below } = this.hidden;
		const pitch = mpp ? TILTED : 0;
		this.travel(x, y, mpp || 500, pitch, this.camera!.bearing, left / 2, (below - top) / 2);
	}

	/** Flies right down to a battle (its place, as loadSpot tells it), to look along the lines between those who fight. */
	watch(site: number[], war: number): void {
		const { left, top, below } = this.hidden;
		this.battles?.again();
		const turn = 2 * Math.PI * turnOf(site, war) + 0.35;
		this.travel(site[0], site[1], 0.075, 68 * DEGREE, turn, left / 2, (below - top) / 2);
	}

	/** Flies to a view. */
	show([x, y, mpp, pitch, bearing]: View): void {
		this.travel(x, y, mpp, pitch * DEGREE, bearing * DEGREE);
	}

	/** Flies to where (x, y) lies some pixels right of the middle and above it. */
	private travel(
		...[x, y, mpp, pitch, bearing, right = 0, up = 0]: [...View, right?: number, up?: number]
	): void {
		const units = mpp / this.camera!.metresPerUnit;
		const [across, down] = [-right * units, (up * units) / Math.cos(pitch)];
		const [sin, cos] = [Math.sin(bearing), Math.cos(bearing)];
		this.controls!.travel({
			...{ x: x + across * cos - down * sin, y: y + across * sin + down * cos },
			...{ mpp, pitch, bearing }
		});
	}

	/** Flies to (x, y) for a story: the place stands above the words at the foot of the screen. From `mpp` 100 on it is a map more than a view. */
	stage(x: number, y: number, mpp: number, bearing: number): void {
		const pitch = mpp < 100 ? TILTED : TILTED / 2;
		this.travel(x, y, mpp, pitch, bearing, 0, 0.14 * this.camera!.height);
	}

	/** Turns the view slowly from now on, `speed` radians a second, until something else moves it. */
	drift(speed: number): void {
		if (this.controls && !this.controls.still) this.controls.drift = speed;
	}

	/** A picture of the view, as it is on the screen, as a JPEG. */
	async picture(): Promise<Blob> {
		const canvas = await new Promise<HTMLCanvasElement>((taken) => (this.taken = taken));
		return new Promise((done) => canvas.toBlob((blob) => done(blob!), 'image/jpeg', 0.92));
	}

	/** The war whose sign on the map is under screen point (x, y), or -1. */
	warAt(x: number, y: number): number {
		return this.labels?.wars.find(([a, b]) => Math.hypot(a - x, b - y) < 20)?.[2] ?? -1;
	}

	/** The cell under screen point (x, y), or -1 off the map. */
	cellAt(x: number, y: number): number {
		const at = this.camera?.unproject(x, y);
		if (!at || !this.realms) return -1;
		const { width, height } = this.controls!.limits;
		const [i, j] = at.map(Math.floor);
		return i < 0 || j < 0 || i >= width || j >= height ? -1 : this.realms.cells[j * width + i];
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

	/** Shows or hides whose land it is, and the outlines of the cells. */
	mark(borders: boolean, cells: boolean): void {
		this.uniforms!.uRealm.value = Number(borders);
		this.lines!.visible = cells;
	}

	destroy(): void {
		this.destroyed = true;
		this.stop();
	}

	private whole() {
		const { limits } = this.controls!;
		const { width, height } = this.camera!;
		const { left, top, below } = this.hidden;
		const units = Math.max(
			limits.width / (width - left) / 0.92,
			limits.height / (height - top - below) / 0.96
		);
		return {
			x: limits.width / 2 - (units * left) / 2,
			y: limits.height / 2 + (units * (below - top)) / 2,
			mpp: units * this.camera!.metresPerUnit,
			pitch: 0,
			bearing: 0
		};
	}
}

/** Canvases drawn over each other, as one. */
function portrait(...layers: HTMLCanvasElement[]): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	const [{ width, height }] = layers;
	Object.assign(canvas, { width, height });
	const draw = canvas.getContext('2d')!;
	for (const layer of layers) draw.drawImage(layer, 0, 0, width, height);
	return canvas;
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
	if (uNight > 0.0) {
		c = hour(c) * mix(vec3(1.0), vec3(0.55, 0.6, 0.8), uNight * smoothstep(0.0, 0.4, up));
		// Stars, none by the moon; it stands where the sun stood.
		vec2 q = 70.0 * ray.xy / (1.0 + ray.z), i = floor(q), h = hash22(i);
		float clear = smoothstep(0.5, 1.0, uNight) * smoothstep(0.03, 0.3, up) * (1.0 - 0.8 * smoothstep(0.0, 0.7, n)), moon = acos(min(dot(ray, SUN), 1.0));
		c += clear * smoothstep(0.1, 0.02, length(q - i - 0.5 - 0.35 * h)) * vec3(0.8, 0.85, 1.0) * pow(fract(17.0 * h.x), 4.0) * smoothstep(0.05, 0.2, moon);
		float band = dot(ray, vec3(0.6, 0.48, 0.64)); // the stars too far off to tell apart
		c += 0.16 * clear * exp(-30.0 * band * band) * (0.6 + pnoise(ray.xy * 5.0, 512.0) + 0.7 * pnoise(ray.xy * 13.0, 512.0)) * vec3(0.8, 0.82, 1.0) * smoothstep(0.1, 0.5, moon);
		c += smoothstep(0.45, 1.0, uNight) * (vec3(0.95, 0.93, 0.85) * smoothstep(0.0125, 0.0115, moon) + 0.25 * vec3(0.5, 0.6, 0.8) * exp(-9.0 * moon));
	}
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
		'position:absolute;left:8px;top:64px;padding:4px 8px;font:13px monospace;color:#fff;background:#000a;pointer-events:none';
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
