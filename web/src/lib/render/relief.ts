import { Graphics } from 'pixi.js';
import type { WorldDocument } from '#lib/data/contract.ts';
import { coastalCells, hash, stipple } from './cells.ts';
import { atlas } from './palette.ts';

/** Contract landform ids. */
const [HILLS, MOUNTAINS] = [2, 3];

/** Cells this cold or colder lie above the snowline (D-020), so their peaks are drawn snow-capped. */
const SNOW = -6;

/** One relief symbol: its foot's centre, width and height in map units, and a hash that varies its drawing. */
export interface Mark {
	kind: 'mountain' | 'hill' | 'volcano';
	x: number;
	y: number;
	w: number;
	h: number;
	seed: number;
	snow: boolean;
	active?: boolean;
}

const unit = (h: number, shift: number) => ((h >>> shift) & 255) / 255;

/**
 * Relief symbols for the atlas, as an engraver draws them: side-view peaks over mountain cells, taller as the land
 * rises, mounds over hills, and one great peak at each range's summit and each volcano. Points come from the same
 * jittered lattice as the forest symbols (stipple); on coastal cells only near the site, so no foot hangs over the
 * shore. Sorted north to south, so nearer marks overlap farther ones.
 */
export function reliefMarks(world: WorldDocument): Mark[] {
	const { mesh } = world;
	const coastal = coastalCells(mesh);
	const own = [...world.ranges.map((r) => r.peak), ...world.volcanoes.map((v) => v.cell)];
	// Ordinary peaks keep clear of the great ones, which would be lost among them, and of the ground just in front,
	// where their names go (labels.ts).
	const clear = (x: number, y: number) =>
		own.every((c) => {
			const [dx, dy] = [x - mesh.sites[c * 2], y - mesh.sites[c * 2 + 1]];
			return Math.abs(dx) > 16 || dy < -14 || dy > 18;
		});
	const marks: Mark[] = [];
	const at = (cell: number, kind: Mark['kind'], x: number, y: number, h: number, w: number) => {
		const seed = hash(Math.round(x * 8), Math.round(y * 8), 5);
		marks.push({ kind, x, y, w, h, seed, snow: mesh.temperature[cell] <= SNOW });
	};
	for (let cell = 0; cell < mesh.cellCount; cell++) {
		const form = mesh.landform[cell];
		if (form !== HILLS && form !== MOUNTAINS) continue;
		const mountain = form === MOUNTAINS;
		const dots = stipple(mesh, [cell], mountain ? 10 : 19);
		const [sx, sy] = [mesh.sites[cell * 2], mesh.sites[cell * 2 + 1]];
		const rise = Math.min(1, Math.max(0, (mesh.elevation[cell] - 0.6) / 0.35));
		for (let i = 0; i < dots.length; i += 2) {
			const [x, y] = [dots[i], dots[i + 1]];
			if ((coastal[cell] && Math.hypot(x - sx, y - sy) > 3) || !clear(x, y)) continue;
			const r = unit(hash(Math.round(x * 8), Math.round(y * 8), 9), 0);
			if (mountain) {
				const h = (7 + 11 * rise) * (0.8 + 0.4 * r);
				at(cell, 'mountain', x, y, h, h * (1.1 + 0.4 * r) + 3);
			} else at(cell, 'hill', x, y, 2.2 + r, 10 + 3 * r);
		}
	}
	for (const range of world.ranges) {
		const h = 22 + 8 * Math.min(1, range.cells.length / 300);
		at(
			range.peak,
			'mountain',
			mesh.sites[range.peak * 2],
			mesh.sites[range.peak * 2 + 1],
			h,
			h * 1.2
		);
	}
	for (const { cell, active } of world.volcanoes) {
		at(cell, 'volcano', mesh.sites[cell * 2], mesh.sites[cell * 2 + 1], 15, 24);
		marks[marks.length - 1].active = active;
	}
	return marks.sort((a, b) => a.y - b.y);
}

const LIT = 0xece0c4;
const SHADE = 0xbea782;
const SNOWCAP = 0xfdfcf8;

/** Draws reliefMarks: lit north-west faces left in paper, south-east faces shaded and hatched, inked flanks. */
export function reliefSymbols(world: WorldDocument): Graphics {
	const g = new Graphics();
	const ink = { width: 0.6, color: atlas.ink, alpha: 0.85, cap: 'round', join: 'round' } as const;
	const hatch = { width: 0.35, color: atlas.ink, alpha: 0.55, cap: 'round' } as const;
	for (const m of reliefMarks(world)) {
		const { x, y, w, h, seed } = m;
		if (m.kind === 'hill') {
			const [left, right, top] = [x - w / 2, x + w / 2, y - h];
			g.moveTo(left, y)
				.quadraticCurveTo(x, top - h, right, y)
				.closePath()
				.fill(LIT);
			g.moveTo(x + w * 0.05, top)
				.quadraticCurveTo(x + w * 0.35, top + h * 0.1, right, y)
				.lineTo(x + w * 0.2, y)
				.closePath()
				.fill({ color: SHADE, alpha: 0.8 });
			g.moveTo(left, y)
				.quadraticCurveTo(x, top - h, right, y)
				.stroke(ink);
			continue;
		}
		// The silhouette: feet, a shoulder on each flank, and the peak (flat-topped for a volcano).
		const lean = (unit(seed, 0) - 0.5) * w * 0.25;
		const [px, top] = [x + lean, y - h];
		const crater = m.kind === 'volcano' ? w * 0.12 : 0;
		const [left, right] = [x - w / 2, x + w / 2];
		const ls = [left + (px - left) * 0.5 - w * 0.03, y - h * (0.48 + 0.12 * unit(seed, 8))];
		const rs = [right + (px - right) * 0.45 + w * 0.04, y - h * (0.44 + 0.14 * unit(seed, 16))];
		const outline = [left, y, ...ls, px - crater, top, px + crater, top, ...rs, right, y];
		const foot = Math.min(right - w * 0.1, px + w * (0.08 + 0.12 * unit(seed, 24)));
		const mid = [px + crater + (foot - px - crater) * 0.45 + w * 0.03, top + h * 0.45];
		g.poly(outline).fill(LIT);
		g.poly([px + crater, top, ...rs, right, y, foot, y, ...mid]).fill({
			color: SHADE,
			alpha: 0.85
		});
		if (m.snow && m.kind === 'mountain') {
			const line = y - h * 0.68;
			const along = (a: number[], b: number[]) =>
				a[0] + ((b[0] - a[0]) * (line - a[1])) / (b[1] - a[1]);
			const [lx, rx] = [along(ls, [px, top]), along(rs, [px, top])];
			const teeth = [lx, line];
			for (let k = 1; k < 4; k++)
				teeth.push(lx + ((rx - lx) * k) / 4, line + (k % 2 ? h * 0.07 : -h * 0.02));
			g.poly([...teeth, rx, line, px, top]).fill(SNOWCAP);
			g.poly([...teeth, rx, line], false).stroke({ ...hatch, alpha: 0.35 });
		}
		// Hatching down the shaded face, parallel to its flank, shortening toward the foot.
		for (let k = 1; k <= 4; k++) {
			const t = k / 5.2;
			const [ax, ay] = [px + crater + (mid[0] - px - crater) * t * 2, top + (mid[1] - top) * t * 2];
			if (ay > y - h * 0.08 || (m.snow && ay < y - h * 0.68)) continue;
			const len = w * 0.22 * (1 - t * 0.6);
			g.moveTo(ax, ay)
				.lineTo(ax + len * 0.75, ay + len * 0.55)
				.stroke(hatch);
		}
		g.moveTo(left, y)
			.lineTo(ls[0], ls[1])
			.lineTo(px - crater, top)
			.lineTo(px + crater, top)
			.lineTo(rs[0], rs[1])
			.lineTo(right, y)
			.stroke(ink);
		g.moveTo(px + crater, top)
			.lineTo(mid[0], mid[1])
			.lineTo(foot, y)
			.stroke({ ...ink, width: 0.3 });
		if (m.kind === 'volcano') {
			g.ellipse(px, top, crater, crater * 0.35).fill(m.active ? atlas.lava : atlas.ink);
			if (m.active)
				for (let k = 0; k < 3; k++)
					g.circle(px + k * 1.6, top - 2.5 - k * 2.4, 1 + k * 0.5).fill({
						color: atlas.inkFaded,
						alpha: 0.35 - k * 0.08
					});
		}
	}
	return g;
}
