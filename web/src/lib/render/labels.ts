import type { WorldDocument } from '#lib/data/contract.ts';
import { loadSummits } from '#lib/data/world.ts';
import type { Camera } from './camera.ts';
import { atlas } from './palette.ts';

/**
 * The line a feature's name follows: a parabola u = k·(t² − t2) across the feature's principal axis (dx, dy), through
 * the centroid (cx, cy) of its points. t runs along the axis, left to right; u along the normal (−dy, dx). `length`
 * is the feature's extent along the axis.
 */
export interface Arc {
	cx: number;
	cy: number;
	dx: number;
	dy: number;
	k: number;
	t2: number;
	length: number;
}

/** Labels slope at most this much (radians), so they stay readable. */
const STEEPEST = Math.PI / 4.5;

/** Fits an arc to points [x0, y0, ...]: their principal axis and their bend along it. */
export function fitArc(points: ArrayLike<number>): Arc {
	const n = points.length / 2;
	let [cx, cy] = [0, 0];
	for (let i = 0; i < points.length; i += 2)
		[cx, cy] = [cx + points[i] / n, cy + points[i + 1] / n];
	let [xx, yy, xy] = [0, 0, 0];
	for (let i = 0; i < points.length; i += 2) {
		const [x, y] = [points[i] - cx, points[i + 1] - cy];
		[xx, yy, xy] = [xx + x * x, yy + y * y, xy + x * y];
	}
	const angle = 0.5 * Math.atan2(2 * xy, xx - yy); // in (−90°, 90°]
	const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
	const ts: number[] = [];
	const us: number[] = [];
	for (let i = 0; i < points.length; i += 2) {
		const [x, y] = [points[i] - cx, points[i + 1] - cy];
		ts.push(x * dx + y * dy);
		us.push(-x * dy + y * dx);
	}
	const t2 = ts.reduce((s, t) => s + t * t, 0) / n;
	let [num, den] = [0, 0];
	ts.forEach((t, i) => {
		num += (t * t - t2) * us[i];
		den += (t * t - t2) ** 2;
	});
	return { cx, cy, dx, dy, k: den ? num / den : 0, t2, length: Math.max(...ts) - Math.min(...ts) };
}

/**
 * Centres of glyphs `widths` wide set `gap` apart along an arc, centred on its middle, with the angle of the line at
 * each. The bend is eased so the whole label turns through at most 30° (Imhof: under 60°).
 */
export function alongArc(
	arc: Arc,
	widths: number[],
	gap: number
): { x: number; y: number; angle: number }[] {
	const total = widths.reduce((s, w) => s + w, 0) + gap * (widths.length - 1);
	const k = Math.sign(arc.k) * Math.min(Math.abs(arc.k), Math.tan(Math.PI / 12) / total);
	const at = (t: number) => {
		const u = k * (t * t - arc.t2);
		return [arc.cx + arc.dx * t - arc.dy * u, arc.cy + arc.dy * t + arc.dx * u];
	};
	// Walk the curve in small steps, so letters are spaced by length along it, not along the axis.
	const out: { x: number; y: number; angle: number }[] = [];
	const step = total / 400;
	let [t, walked] = [-total / 2, 0];
	let target = widths[0] / 2;
	let [px, py] = at(t);
	for (let i = 0; i < widths.length;) {
		const [x, y] = at(t + step);
		const d = Math.hypot(x - px, y - py);
		if (walked + d >= target) {
			const slope = 2 * k * t;
			out.push({ x, y, angle: Math.atan2(arc.dy + arc.dx * slope, arc.dx - arc.dy * slope) });
			target += widths[i] / 2 + gap + (widths[i + 1] ?? 0) / 2;
			i++;
			continue;
		}
		[t, walked, px, py] = [t + step, walked + d, x, y];
	}
	return out;
}

interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

const overlaps = (a: Box, b: Box) =>
	a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** A range's name. */
interface RangeLabel {
	arc: Arc;
	size: number;
	letters: string[];
	widths: number[];
}

const css = (c: number, alpha = 1) =>
	`rgb(${(c >> 16) & 255} ${(c >> 8) & 255} ${c & 255} / ${alpha})`;
const font = (size: number, italic: boolean) => `${italic ? 'italic ' : ''}${size}px "EB Garamond"`;

/**
 * Names on the atlas, after Imhof: ranges in spaced capitals along a gentle arc over the range, summits and volcanoes
 * in italics with their height. Drawn over the ground on a canvas of their own, upright and at a constant size however
 * the view tilts or turns; a name shows only where it fits its range and misses every name of higher rank (ranges by
 * size, then summits, then volcanoes), so detail grows as you zoom in.
 */
export class MapLabels {
	readonly canvas = document.createElement('canvas');
	private readonly pen = this.canvas.getContext('2d')!;
	private readonly ranges: RangeLabel[];
	private points: { x: number; y: number; name: string; height: string }[] = [];
	/** What the last drawing showed; the same view needs no new one. */
	private drawn = '';

	constructor(world: WorldDocument) {
		const { mesh } = world;
		const site = (cell: number) => [mesh.sites[cell * 2], mesh.sites[cell * 2 + 1]];
		this.canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none';
		this.ranges = world.ranges.map((range) => ({
			arc: fitArc(range.cells.flatMap(site)),
			size: range.cells.length >= 150 ? 17 : range.cells.length >= 40 ? 14 : 12,
			letters: [...range.name.toUpperCase()],
			widths: []
		}));
		const names = [...world.ranges.map((r) => r.peakName), ...world.volcanoes.map((v) => v.name)];
		// Summits show once the engine has found them.
		void loadSummits(world.seed).then((summits) => {
			this.points = summits.map(([x, y, metres], i) => {
				const height = `${(Math.round(metres / 10) * 10).toLocaleString('en-US')} m`;
				return { x, y, name: names[i], height };
			});
			this.drawn = '';
		});
	}

	resize(width: number, height: number, dpr: number): void {
		[this.canvas.width, this.canvas.height] = [width * dpr, height * dpr];
		[this.canvas.style.width, this.canvas.style.height] = [`${width}px`, `${height}px`];
		this.pen.setTransform(dpr, 0, 0, dpr, 0, 0);
		this.pen.lineJoin = 'round';
		this.pen.textAlign = 'center';
		this.drawn = '';
	}

	/** Lays out and draws the names `camera` sees; `heightAt` gives the ground's height (metres) at a map point. */
	draw(camera: Camera, heightAt: (x: number, y: number) => number): void {
		const { x, y, mpp, pitch, bearing, ground } = camera;
		const view = [x * 1000, y * 1000, mpp * 100, pitch * 1000, bearing * 1000, ground / mpp];
		const key = view.map(Math.round).join();
		if (key === this.drawn) return;
		this.drawn = key;
		this.pen.clearRect(0, 0, camera.width, camera.height);
		const placed: Box[] = [];
		// Claims the boxes if none overlaps one already claimed.
		const free = (...boxes: Box[]) =>
			!boxes.some((box) => placed.some((b) => overlaps(b, box))) && placed.push(...boxes) > 0;
		const project = (px: number, py: number) =>
			camera.project(px, py, heightAt(px, py) * camera.lift);

		for (const label of this.ranges) {
			const { size, letters } = label;
			const arc = onScreen(label.arc, project);
			if (!arc) continue;
			if (!label.widths.length) {
				this.pen.font = font(size, false);
				label.widths = letters.map((c) => (c === ' ' ? 0.3 * size : this.pen.measureText(c).width));
			}
			// Shrink a long name to its range, down to 10 px, then space its letters out to 70% of the range.
			const natural = label.widths.reduce((s, w) => s + w, 0) * 1.15;
			const px = Math.max(10, Math.min(size, (size * arc.length * 0.9) / natural));
			const widths = label.widths.map((w) => (w * px) / size);
			const used = widths.reduce((s, w) => s + w, 0);
			const gap = Math.min(
				0.8 * px,
				Math.max(0.15 * px, (0.7 * arc.length - used) / Math.max(1, widths.length - 1))
			);
			if (used + gap * (widths.length - 1) >= 1.3 * arc.length) continue;
			const spots = alongArc(arc, widths, gap);
			// A box a letter, so a slanting name doesn't claim the whole rectangle around it.
			const r = px * 0.6;
			if (
				!free(
					...spots.map((s) => ({ left: s.x - r, top: s.y - r, right: s.x + r, bottom: s.y + r }))
				)
			)
				continue;
			letters.forEach((c, i) => this.write(c, spots[i].x, spots[i].y, px, false, spots[i].angle));
		}

		// Summits and volcanoes: named in the clearing in front of the peak, or over it in a tilted view, else beside it.
		for (const { x, y, name, height } of this.points) {
			const at = project(x, y);
			if (!at || at[2] * mpp > 1000 || at[2] > 5) continue;
			const [sx, sy] = at;
			this.pen.font = font(15, true);
			const half = this.pen.measureText(name).width / 2 + 3;
			const spot = [
				[sx, pitch > 0.4 ? sy - 40 : sy + 2],
				[sx + 14 + half, sy - 26],
				[sx - 14 - half, sy - 26]
			].find(([cx, top]) => free({ left: cx - half, top, right: cx + half, bottom: top + 32 }));
			if (!spot) continue;
			this.write(name, spot[0], spot[1] + 9, 15, true);
			this.write(height, spot[0], spot[1] + 24, 11, true, 0, atlas.inkFaded);
		}
	}

	/** Writes `text` centred on (x, y), over a halo of parchment. */
	private write(
		text: string,
		x: number,
		y: number,
		size: number,
		italic: boolean,
		angle = 0,
		colour: number = atlas.ink
	): void {
		const { pen } = this;
		pen.save();
		pen.translate(x, y);
		pen.rotate(angle);
		pen.font = font(size, italic);
		pen.strokeStyle = css(atlas.parchment, 0.85);
		pen.lineWidth = size / 3.2;
		pen.fillStyle = css(colour);
		pen.strokeText(text, 0, 0.33 * size);
		pen.fillText(text, 0, 0.33 * size);
		pen.restore();
	}
}

/**
 * A range's arc as the view shows it (screen pixels): through its projected ends and middle, turned to read left to
 * right and never too steep to read; null if any of it lies behind the eye.
 */
export function onScreen(
	arc: Arc,
	project: (x: number, y: number) => [number, number, number] | null
): Arc | null {
	const at = (t: number) => {
		const u = arc.k * (t * t - arc.t2);
		return project(arc.cx + arc.dx * t - arc.dy * u, arc.cy + arc.dy * t + arc.dx * u);
	};
	let [a, b] = [at(-arc.length / 2), at(arc.length / 2)];
	const middle = at(0);
	if (!a || !b || !middle || middle[2] > 5) return null;
	if (b[0] < a[0]) [a, b] = [b, a];
	const [x, y] = [b[0] - a[0], b[1] - a[1]];
	const slope = Math.atan2(y, x);
	const angle = Math.max(-STEEPEST, Math.min(STEEPEST, slope));
	const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
	const length = Math.hypot(x, y) * Math.cos(slope - angle);
	// How far the middle bows out of the line between the ends, along the normal (−dy, dx).
	const bow = -(middle[0] - (a[0] + b[0]) / 2) * dy + (middle[1] - (a[1] + b[1]) / 2) * dx;
	return { cx: middle[0], cy: middle[1], dx, dy, k: (-4 * bow) / length ** 2, t2: 0, length };
}
