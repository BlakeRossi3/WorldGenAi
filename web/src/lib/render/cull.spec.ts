import { Frustum, Group, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { inCells, settle } from './cull.ts';

describe('inCells', () => {
	// x, y, the ground's height.
	const things = Float32Array.from([10, 10, 300, 90, 12, 310, 88, 70, -5, 99.9, 99.9, 20]);

	it('puts everything in one cell, and inside that cell’s sphere', () => {
		const cells = inCells(things, 3, 2, 100, 5);
		expect(cells.map((c) => c.corner)).toEqual([
			[0, 0],
			[75, 0],
			[75, 50],
			[75, 75]
		]);
		for (const { things: own, around } of cells)
			expect(around.containsPoint(new Vector3(own.array[0], -own.array[1], own.array[2]))).toBe(
				true
			);
	});

	it('keeps those in view', () => {
		const group = new Group();
		settle(group, [1000, 2000], 2);
		group.updateMatrixWorld();
		// Looking at 40 m around the second of them: 1090 m east, 2012 m south, 310 m up, twice exaggerated.
		const box = new Matrix4().makeOrthographic(1070, 1110, -1992, -2032, -660, -580);
		const view = new Frustum().setFromProjectionMatrix(box);
		const seen = inCells(things, 3, 2, 100, 5).map(({ around }) =>
			view.intersectsSphere(around.clone().applyMatrix4(group.matrixWorld))
		);
		expect(seen).toEqual([false, true, false, false]);
	});
});
