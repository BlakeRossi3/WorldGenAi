import { Container, Text, type TextStyleOptions } from 'pixi.js';
import type { WorldDocument } from '#lib/data/contract.ts';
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

/** Fits an arc to points [x0, y0, ...]: their principal axis (no steeper than 40°) and their bend along it. */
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
	let angle = 0.5 * Math.atan2(2 * xy, xx - yy); // in (−90°, 90°]: always reads left to right
	angle = Math.max(-STEEPEST, Math.min(STEEPEST, angle));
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

const ink = (size: number, italic = false, color: number = atlas.ink): TextStyleOptions => ({
	fontFamily: 'EB Garamond',
	fontStyle: italic ? 'italic' : 'normal',
	fontSize: size,
	fill: color,
	stroke: { color: atlas.parchment, width: size / 3.2, alpha: 0.85, join: 'round' }
});

/** A range name: one Text a letter, so it can follow its arc. */
interface RangeLabel {
	arc: Arc;
	size: number;
	letters: (Text | null)[];
	widths: number[];
}

/**
 * Names on the atlas, after Imhof: ranges in spaced capitals along a gentle arc over the range, summits and volcanoes
 * in italics with their height. Text keeps a constant size on screen; a name shows only where it fits its range and
 * misses every name of higher rank (ranges by size, then summits, then volcanoes), so detail grows as you zoom in.
 */
export class MapLabels {
	readonly container = new Container();
	private readonly ranges: RangeLabel[];
	private readonly points: { x: number; y: number; label: Container }[] = [];

	constructor(world: WorldDocument) {
		const { mesh, map } = world;
		const site = (cell: number) => [mesh.sites[cell * 2], mesh.sites[cell * 2 + 1]];
		this.ranges = world.ranges.map((range) => {
			const size = range.cells.length >= 150 ? 17 : range.cells.length >= 40 ? 14 : 12;
			const letters = [...range.name.toUpperCase()].map((c) =>
				c === ' '
					? null
					: this.container.addChild(new Text({ text: c, style: ink(size), anchor: 0.5 }))
			);
			const widths = letters.map((t) => (t ? t.width - size / 3.2 : size * 0.3)); // less the halo
			return { arc: fitArc(range.cells.flatMap(site)), size, letters, widths };
		});
		const metres = (cell: number) =>
			Math.round(((mesh.elevation[cell] - map.seaLevel) * map.metresPerElevation) / 10) * 10;
		const place = (cell: number, name: string) => {
			const label = new Container();
			label.addChild(new Text({ text: name, style: ink(15, true), anchor: { x: 0.5, y: 0 } }));
			const height = `${metres(cell).toLocaleString('en-US')} m`;
			label.addChild(
				new Text({
					text: height,
					style: ink(11, true, atlas.inkFaded),
					anchor: { x: 0.5, y: 0 },
					y: 16
				})
			);
			const [x, y] = site(cell);
			this.points.push({ x, y, label: this.container.addChild(label) });
		};
		for (const range of world.ranges) place(range.peak, range.peakName);
		for (const volcano of world.volcanoes) place(volcano.cell, volcano.name);
	}

	/** Lays the names out for `scale` screen pixels a map unit. */
	update(scale: number): void {
		const placed: Box[] = [];
		// Claims the boxes if none overlaps one already claimed.
		const free = (...boxes: Box[]) =>
			!boxes.some((box) => placed.some((b) => overlaps(b, box))) && placed.push(...boxes) > 0;
		for (const { arc, size, letters, widths } of this.ranges) {
			// Shrink a long name to its range, down to 10 px, then space its letters out to 70% of the range.
			const natural = widths.reduce((s, w) => s + w, 0) * 1.15;
			const px = Math.max(10, Math.min(size, (size * arc.length * scale * 0.9) / natural));
			const zoom = px / size / scale; // map units a text pixel
			const ws = widths.map((w) => w * zoom);
			const used = ws.reduce((s, w) => s + w, 0);
			const em = px / scale;
			const gap = Math.min(
				0.8 * em,
				Math.max(0.15 * em, (0.7 * arc.length - used) / Math.max(1, ws.length - 1))
			);
			const spots = alongArc(arc, ws, gap);
			// A box a letter, so a slanting name doesn't claim the whole rectangle around it.
			const r = (px * 0.6) / scale;
			const boxes = spots.map(({ x, y }) => ({
				left: x - r,
				top: y - r,
				right: x + r,
				bottom: y + r
			}));
			const show = used + gap * (ws.length - 1) < 1.3 * arc.length && free(...boxes);
			letters.forEach((letter, i) => {
				if (!letter) return;
				letter.visible = show;
				letter.position.set(spots[i].x, spots[i].y);
				letter.rotation = spots[i].angle;
				letter.scale.set(zoom);
			});
		}
		// Summits and volcanoes: named in the clearing in front of the peak (relief.ts), else beside it.
		for (const { x, y, label } of this.points) {
			label.scale.set(1 / scale);
			const [half, height] = [label.width / 2, label.height];
			const spot = [
				[x, y + 2],
				[x + 14 + half, y - 10 - height / 2],
				[x - 14 - half, y - 10 - height / 2]
			].find(
				([cx, top]) =>
					scale > 1.2 && free({ left: cx - half, top, right: cx + half, bottom: top + height })
			);
			label.visible = spot !== undefined;
			if (spot) label.position.set(spot[0], spot[1]);
		}
	}
}
