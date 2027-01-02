import { MAX_PITCH, Camera } from './camera.ts';

/** Bounds the controls keep the camera in. */
export interface Limits {
	/** Map size, map units. */
	width: number;
	height: number;
	/** Metres per pixel, closest and farthest. */
	nearest: number;
	farthest: number;
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
/** The key pressed; = is + without Shift. */
const key = (e: KeyboardEvent) => e.key.toLowerCase().replace('=', '+');
/**
 * The way from one view to another that feels smoothest (van Wijk and Nuij, 2003): out far enough to see both, over, and in again. `wide` are the
 * widths of the first and last views and `far` the distance between them, in the same measure. Gives how long the way is, and at any
 * point of it the width and how far along the distance one is.
 */
export function voyage([from, to]: [number, number], far: number) {
	const RHO = 1.3; // how much it likes to zoom rather than to slide
	if (far < 1e-3 * Math.min(from, to))
		return {
			length: Math.abs(Math.log(to / from)) / RHO,
			at: (s: number) => [from * Math.exp((to < from ? -1 : 1) * RHO * s), 1]
		};
	const lean = (width: number, sign: number) => {
		const b = (to * to - from * from + sign * RHO ** 4 * far * far) / (2 * width * RHO ** 2 * far);
		return Math.log(-b + Math.sqrt(b * b + 1));
	};
	const [r0, r1] = [lean(from, 1), lean(to, -1)];
	return {
		length: (r1 - r0) / RHO,
		at: (s: number) => [
			(from * Math.cosh(r0)) / Math.cosh(RHO * s + r0),
			((from / RHO ** 2) * (Math.cosh(r0) * Math.tanh(RHO * s + r0) - Math.sinh(r0))) / far
		]
	};
}
/** The turn from angle `b` to `a`, the short way round. */
export const turn = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/**
 * Moves the camera (D-033) the way map apps have taught everyone. Touch: one finger drags, two pinch to zoom, twist to
 * turn, and slide up or down together to tilt. Mouse: drag, wheel to zoom at the pointer, right-drag (or Ctrl or Shift)
 * to turn and tilt. Keys: arrows move, + and − zoom, Q and E turn, R and F tilt. Drags and zooms glide to a stop.
 */
export class Controls {
	private readonly pointers = new Map<number, { x: number; y: number }>();
	/** What two fingers are doing, decided once they have moved enough: tilting, or zooming and turning. */
	private pair: {
		mode?: 'tilt' | 'zoom';
		x0: number;
		y0: number;
		gap0: number;
		angle0: number;
	} | null = null;
	private twisting = false;
	private turning = false;
	/** Glide after a drag, screen pixels a second. */
	private readonly glide = { x: 0, y: 0 };
	private lastMove = 0;
	/** Zoom still to come, as a power of two, about a screen point. */
	private zoom = { left: 0, x: 0, y: 0 };
	private flight: {
		to: Partial<Record<'mpp' | 'pitch' | 'bearing' | 'x' | 'y', number>>;
		t: number;
	} | null = null;
	private journey: { to: Camera; at: (part: number) => void; seconds: number; t: number } | null =
		null;
	/** How fast the view turns by itself, radians a second. */
	drift = 0;
	/** Whether flights are over at once, for those who don't want things to move. */
	still = false;
	private readonly keys = new Set<string>();
	private readonly abort = new AbortController();

	constructor(
		private readonly camera: Camera,
		private readonly host: HTMLElement,
		readonly limits: Limits
	) {
		const on = <K extends keyof HTMLElementEventMap>(
			type: K,
			handler: (e: HTMLElementEventMap[K]) => void
		) => host.addEventListener(type, handler, { signal: this.abort.signal, passive: false });
		on('pointerdown', (e) => this.down(e));
		on('pointermove', (e) => this.moved(e));
		for (const type of ['pointerup', 'pointercancel'] as const) on(type, (e) => this.up(e));
		on('contextmenu', (e) => e.preventDefault());
		on('wheel', (e) => {
			e.preventDefault();
			// A notch is ~100 pixels (or 3 lines); trackpad pinches arrive as small Ctrl-wheel steps.
			const pixels = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
			this.zoomBy(-pixels * (e.ctrlKey ? 0.01 : 1 / 450), e.offsetX, e.offsetY);
		});
		on('dblclick', (e) => this.zoomBy(e.shiftKey ? -1 : 1, e.offsetX, e.offsetY));
		on('keydown', (e) => {
			if (e.ctrlKey || e.metaKey || e.altKey) return;
			if (/^(Arrow\w+|[-+=qerf])$/i.test(e.key)) {
				this.keys.add(key(e));
				this.halt();
				e.preventDefault();
			}
		});
		on('keyup', (e) => this.keys.delete(key(e)));
		on('blur', () => this.keys.clear());
	}

	/** Whether anything is moving the view, or about to. */
	get busy(): boolean {
		return (
			this.pointers.size + this.keys.size > 0 ||
			this.flight !== null ||
			this.journey !== null ||
			this.drift !== 0 ||
			this.zoom.left !== 0
		);
	}

	/** The view it travels to, while it does. */
	get aim(): Camera | undefined {
		return this.journey?.to;
	}

	/** Zooms in by `steps` powers of two, smoothly, about screen point (x, y). */
	zoomBy(steps: number, x = this.camera.width / 2, y = this.camera.height / 2): void {
		this.flight = this.journey = null;
		this.drift = 0;
		this.zoom = { left: this.zoom.left + steps, x, y };
	}

	/** Eases the camera to new values of any of its fields. */
	flyTo(to: NonNullable<Controls['flight']>['to']): void {
		this.halt();
		this.flight = { to, t: this.still ? Infinity : 0 };
	}

	/** Travels to a view as a bird would, in 2 to 7 seconds. */
	travel(to: { x: number; y: number; mpp: number; pitch: number; bearing?: number }): void {
		const c = this.camera;
		const { x, y, pitch, bearing } = c;
		const wide = c.width / c.metresPerUnit;
		const way = voyage([c.mpp * wide, to.mpp * wide], Math.hypot(to.x - x, to.y - y));
		const round = turn(to.bearing ?? bearing, bearing);
		this.halt();
		const { width, height } = c;
		this.journey = {
			to: Object.assign(new Camera(c.metresPerUnit), { width, height, bearing, ...to }),
			t: this.still ? Infinity : 0,
			seconds: clamp(way.length * 0.9, 2, 7),
			at: (part) => {
				const [w, u] = way.at(part * way.length);
				[c.mpp, c.x, c.y] = [w / wide, x + (to.x - x) * u, y + (to.y - y) * u];
				[c.pitch, c.bearing] = [pitch + (to.pitch - pitch) * part, bearing + round * part];
			}
		};
	}

	/** Stops all that moves the view by itself. */
	halt(): void {
		this.flight = this.journey = null;
		this.drift = this.glide.x = this.glide.y = this.zoom.left = 0;
	}

	/** Advances glides, zooms and flights by `dt` seconds. */
	tick(dt: number): void {
		const c = this.camera;
		if (this.zoom.left) {
			const all = Math.abs(this.zoom.left) < 0.002;
			const step = all ? this.zoom.left : this.zoom.left * (1 - Math.exp(-dt * 11));
			this.zoom.left -= step;
			c.around(this.zoom.x, this.zoom.y, () => this.scale(2 ** step));
		}
		if (!this.pointers.size && Math.hypot(this.glide.x, this.glide.y) > 8) {
			this.drag(this.glide.x * dt, this.glide.y * dt);
			const slow = Math.exp(-dt * 4.5);
			this.glide.x *= slow;
			this.glide.y *= slow;
		}
		if (this.flight) {
			// Critically damped steps towards the target; zoom in powers of two, bearing the short way round.
			this.flight.t += dt;
			const f = this.flight.t > 1.4 ? 1 : 1 - Math.exp(-dt * 6);
			const { mpp, bearing, ...rest } = this.flight.to;
			if (mpp !== undefined) c.mpp *= (mpp / c.mpp) ** f;
			if (bearing !== undefined) c.bearing += turn(bearing, c.bearing) * f;
			for (const [k, v] of Object.entries(rest) as ['x' | 'y' | 'pitch', number][])
				c[k] += (v - c[k]) * f;
			if (f === 1) this.flight = null;
		}
		if (this.journey) {
			const { at, seconds } = this.journey;
			const t = Math.min(1, (this.journey.t += dt) / seconds);
			at(t * t * (3 - 2 * t));
			if (t === 1) this.journey = null;
		}
		c.bearing += this.drift * dt;
		if (this.keys.size) {
			const k = (plus: string, minus: string) =>
				Number(this.keys.has(plus)) - Number(this.keys.has(minus));
			const push = 700 * dt;
			this.drag(k('arrowleft', 'arrowright') * push, k('arrowup', 'arrowdown') * push);
			this.scale(2 ** (k('+', '-') * dt * 1.5));
			c.bearing += k('e', 'q') * dt * 1.2;
			c.pitch = clamp(c.pitch + k('r', 'f') * dt, 0, MAX_PITCH);
		}
		this.settle();
	}

	destroy(): void {
		this.abort.abort();
	}

	private scale(factor: number): void {
		this.camera.mpp = clamp(this.camera.mpp / factor, this.limits.nearest, this.limits.farthest);
	}

	/** Slides the ground by (dx, dy) screen pixels: exact at the middle of the screen, at any tilt. */
	private drag(dx: number, dy: number): void {
		const { width, height } = this.camera;
		// Not across the horizon: a drag is measured from the middle, where the ground always is.
		const [mx, my] = [width / 2, height / 2];
		const from = this.camera.unproject(mx, my);
		const to = this.camera.unproject(mx + clamp(dx, -mx, mx), my + clamp(dy, -my / 2, my));
		if (from && to) this.camera.move(from[0] - to[0], from[1] - to[1]);
	}

	/** Keeps the point looked at on the map. */
	private settle(): void {
		const c = this.camera;
		const { width, height } = this.limits;
		// From so far that all of it shows, the map may lie beside what hides the middle.
		const free = Math.max(0, (Math.min(c.width, c.height) * c.mpp) / c.metresPerUnit / width - 1);
		c.x = clamp(c.x, 0 - free * width, (1 + free) * width);
		c.y = clamp(c.y, 0 - free * height, (1 + free) * height);
		c.update();
	}

	private at(e: PointerEvent): { x: number; y: number } {
		const box = this.host.getBoundingClientRect();
		return { x: e.clientX - box.left, y: e.clientY - box.top };
	}

	private down(e: PointerEvent): void {
		this.host.setPointerCapture(e.pointerId);
		this.pointers.set(e.pointerId, this.at(e));
		this.turning = e.button === 2 || e.ctrlKey || e.shiftKey;
		this.halt();
		this.startPair();
	}

	private up(e: PointerEvent): void {
		this.pointers.delete(e.pointerId);
		// Held still before letting go: no glide.
		if (performance.now() - this.lastMove > 60) this.glide.x = this.glide.y = 0;
		this.startPair();
	}

	private startPair(): void {
		this.twisting = false;
		if (this.pointers.size !== 2) {
			this.pair = null;
			return;
		}
		const { x, y, gap, angle } = this.fingers();
		this.pair = { x0: x, y0: y, gap0: gap, angle0: angle };
	}

	private fingers() {
		const [a, b] = [...this.pointers.values()];
		return {
			x: (a.x + b.x) / 2,
			y: (a.y + b.y) / 2,
			gap: Math.hypot(b.x - a.x, b.y - a.y),
			angle: Math.atan2(b.y - a.y, b.x - a.x)
		};
	}

	private moved(e: PointerEvent): void {
		const last = this.pointers.get(e.pointerId);
		if (!last) return;
		const c = this.camera;
		const was = this.pair && this.fingers();
		const now = this.at(e);
		const [dx, dy] = [now.x - last.x, now.y - last.y];
		this.pointers.set(e.pointerId, now);
		if (this.pointers.size === 1) {
			if (this.turning) {
				c.bearing += dx * 0.006;
				c.pitch = clamp(c.pitch - dy * 0.006, 0, MAX_PITCH);
			} else {
				const from = c.unproject(last.x, last.y);
				const to = c.unproject(now.x, now.y);
				// Near the horizon a pixel is kilometres: move as at the middle instead.
				if (from && to && now.y > c.height * 0.3 * Math.min(1, c.pitch))
					c.move(from[0] - to[0], from[1] - to[1]);
				else this.drag(dx, dy);
				const dt = Math.max(4, performance.now() - this.lastMove) / 1000;
				const blend = Math.min(1, dt * 20);
				this.glide.x += (dx / dt - this.glide.x) * blend;
				this.glide.y += (dy / dt - this.glide.y) * blend;
			}
			this.lastMove = performance.now();
		} else if (this.pair && was) {
			const is = this.fingers();
			const p = this.pair;
			if (!p.mode) {
				// Fingers sliding up or down side by side tilt; anything else zooms, turns and drags.
				const slid = Math.abs(is.y - p.y0);
				const pinched = Math.abs(is.gap - p.gap0);
				const level = Math.abs(Math.sin(p.angle0)) < 0.6;
				if (pinched > 8 || Math.abs(is.x - p.x0) > 10) p.mode = 'zoom';
				else if (slid > 8) p.mode = level ? 'tilt' : 'zoom';
			}
			if (p.mode === 'tilt') c.pitch = clamp(c.pitch - (is.y - was.y) * 0.008, 0, MAX_PITCH);
			else if (p.mode === 'zoom') {
				this.twisting ||= Math.abs(turn(is.angle, p.angle0)) > 0.12;
				const before = c.unproject(was.x, was.y);
				this.scale(is.gap / Math.max(was.gap, 1));
				if (this.twisting) c.bearing -= turn(is.angle, was.angle);
				c.update();
				const after = before && c.unproject(is.x, is.y);
				if (before && after) c.move(before[0] - after[0], before[1] - after[1]);
			}
		}
		this.settle();
	}
}
