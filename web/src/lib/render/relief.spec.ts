import { describe, expect, it } from 'vitest';
import type { WorldDocument } from '#lib/data/contract.ts';
import { reliefMarks } from './relief.ts';

// A 5 × 3 grid of 30-unit squares: sea in column 0, a mountain range in columns 1–3 (snowy in row 0), hills in
// column 4 with a volcano at its foot.
const [cols, rows, size] = [5, 3, 30];
const cells = cols * rows;
const at = (c: number, r: number) => r * cols + c;
const vertex = (c: number, r: number) => r * (cols + 1) + c;
const column = (cell: number) => cell % cols;
const world = {
	mesh: {
		cellCount: cells,
		sites: Array.from({ length: cells }, (_, i) => [
			(column(i) + 0.5) * size,
			(Math.floor(i / cols) + 0.5) * size
		]).flat(),
		vertexCount: (cols + 1) * (rows + 1),
		vertices: Array.from({ length: (cols + 1) * (rows + 1) }, (_, v) => [
			(v % (cols + 1)) * size,
			Math.floor(v / (cols + 1)) * size
		]).flat(),
		cellOffsets: Array.from({ length: cells + 1 }, (_, i) => i * 4),
		cellVertices: Array.from({ length: cells }, (_, i) => {
			const [c, r] = [column(i), Math.floor(i / cols)];
			return [vertex(c, r), vertex(c + 1, r), vertex(c + 1, r + 1), vertex(c, r + 1)];
		}).flat(),
		water: Array.from({ length: cells }, (_, i) => (column(i) === 0 ? 1 : 0)),
		landform: Array.from({ length: cells }, (_, i) => [0, 3, 3, 3, 2][column(i)]),
		elevation: Array.from({ length: cells }, (_, i) => [0.1, 0.8, 0.9, 0.8, 0.5][column(i)]),
		temperature: Array.from({ length: cells }, (_, i) => (i < cols ? -10 : 5))
	},
	ranges: [
		{
			name: 'Test Mountains',
			cells: [1, 2, 3, 6, 7, 8, 11, 12, 13],
			peak: at(2, 1),
			peakName: 'Mount Test'
		}
	],
	volcanoes: [{ name: 'Fumo', cell: at(4, 2), active: true }]
} as unknown as WorldDocument;

const marks = reliefMarks(world);
const cellAt = (x: number, y: number) => at(Math.floor(x / size), Math.floor(y / size));

describe('reliefMarks', () => {
	it('draws peaks on mountains and mounds on hills, nowhere else, north to south', () => {
		expect(marks.filter((m) => m.kind === 'mountain').length).toBeGreaterThan(9);
		expect(marks.some((m) => m.kind === 'hill')).toBe(true);
		for (const m of marks.filter((m) => m.kind !== 'volcano'))
			expect(world.mesh.landform[cellAt(m.x, m.y)]).toBe(m.kind === 'mountain' ? 3 : 2);
		expect(marks.map((m) => m.y)).toEqual(marks.map((m) => m.y).sort((a, b) => a - b));
	});

	it('raises the summit above every peak and keeps the ground before it clear for its name', () => {
		const [sx, sy] = [75, 45];
		const summit = marks.find((m) => m.x === sx && m.y === sy)!;
		const others = marks.filter((m) => m !== summit && m.kind === 'mountain');
		expect(others.every((m) => m.h < summit.h)).toBe(true);
		expect(others.every((m) => Math.abs(m.x - sx) > 16 || m.y - sy < -14 || m.y - sy > 18)).toBe(
			true
		);
		expect(marks.find((m) => m.kind === 'volcano')).toMatchObject({ x: 135, y: 75, active: true });
	});

	it('caps peaks with snow only above the snowline, and keeps coastal feet near their site', () => {
		for (const m of marks) expect(m.snow).toBe(world.mesh.temperature[cellAt(m.x, m.y)] <= -6);
		for (const m of marks.filter((m) => column(cellAt(m.x, m.y)) === 1)) {
			const cell = cellAt(m.x, m.y);
			const [sx, sy] = [world.mesh.sites[cell * 2], world.mesh.sites[cell * 2 + 1]];
			expect(Math.hypot(m.x - sx, m.y - sy)).toBeLessThanOrEqual(3);
		}
	});
});
