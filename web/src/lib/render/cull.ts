import { Group, InstancedInterleavedBuffer, Sphere, Vector3 } from 'three';

/** Cells along a side of a tile. */
const CELLS = 4;

/** What stands in one cell of a tile. */
export interface Cell {
	things: InstancedInterleavedBuffer;
	/** Its corner, metres from the tile's. */
	corner: number[];
	/** Its side, metres. */
	wide: number;
	/** A sphere around all in it, in the space of a group placed by `settle`. */
	around: Sphere;
}

/** A sphere around these things, as inCells takes them, in the space of a group placed by `settle`. */
export function around(list: Float32Array, stride: number, foot: number, reach: number): Sphere {
	const [low, high] = [
		new Vector3(Infinity, Infinity, Infinity),
		new Vector3().subScalar(Infinity)
	];
	const at = new Vector3();
	for (let k = 0; k < list.length; k += stride) {
		at.set(list[k], -list[k + 1], list[k + foot]);
		low.min(at);
		high.max(at);
	}
	return new Sphere(low.clone().add(high).multiplyScalar(0.5), low.distanceTo(high) / 2 + reach);
}

/**
 * The things of a tile `span` metres across by the cell they stand in, so that three draws only the cells in view, and those
 * far off can be drawn in less detail (PERF-011). Each is `stride` floats, x and y (metres from the tile's corner) first and the
 * ground's height at `foot`, and none reaches further than `reach` metres from there.
 */
export function inCells(
	list: Float32Array,
	stride: number,
	foot: number,
	span: number,
	reach: number
): Cell[] {
	const wide = span / CELLS;
	const cells: number[][] = Array.from({ length: CELLS * CELLS }, () => []);
	for (let k = 0; k < list.length; k += stride) {
		const [i, j] = [list[k], list[k + 1]].map((v) =>
			Math.min(CELLS - 1, Math.max(0, Math.floor(v / wide)))
		);
		cells[j * CELLS + i].push(k);
	}
	return cells.flatMap((from, c) => {
		if (!from.length) return [];
		const own = new Float32Array(from.length * stride);
		from.forEach((k, n) => own.set(list.subarray(k, k + stride), n * stride));
		return {
			things: new InstancedInterleavedBuffer(own, stride),
			corner: [(c % CELLS) * wide, Math.floor(c / CELLS) * wide],
			wide,
			around: around(own, stride, foot, reach)
		};
	});
}

/** Lays a group of cells where their tile's corner is, metres from the point looked at, at this vertical exaggeration. The shaders place things themselves: three only needs it to tell what is in view. */
export function settle(group: Group, [x, y]: number[], lift: number): void {
	group.position.set(x, -y, 0);
	group.scale.z = lift;
}
