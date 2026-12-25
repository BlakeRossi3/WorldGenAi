import { describe, expect, it } from 'vitest';
import { Camera } from './camera.ts';

function camera(pitch = 0, bearing = 0) {
	const c = new Camera(1250);
	Object.assign(c, { x: 500, y: 400, mpp: 125, width: 800, height: 600, pitch, bearing });
	c.update();
	return c;
}

describe('Camera', () => {
	it('is an ordinary map when it looks straight down: north up, mpp metres a pixel', () => {
		const c = camera();
		const [x, y] = c.unproject(500, 200)!; // 100 px right of the middle and 100 up: 10 units
		expect(x).toBeCloseTo(510);
		expect(y).toBeCloseTo(390);
	});

	it('puts the way it faces at the top of the screen', () => {
		const [x, y] = camera(0, Math.PI / 2).unproject(400, 200)!; // facing east
		expect(x).toBeCloseTo(510);
		expect(y).toBeCloseTo(400);
	});

	it('projects what it unprojects, at any tilt and bearing, and sees no ground above the horizon', () => {
		const c = camera(1.2, 0.7);
		const [x, y] = c.unproject(150, 420)!;
		const [sx, sy] = c.project(x, y, 0)!;
		expect([sx, sy]).toEqual([expect.closeTo(150), expect.closeTo(420)]);
		expect(camera(1.257).unproject(400, 0)).toBeNull();
		expect(c.project(500 - 1e4 * Math.sin(0.7), 400 + 1e4 * Math.cos(0.7), 0)).toBeNull(); // behind the eye
	});

	it('keeps the ground under a screen point through a change', () => {
		const c = camera(0.9, 0.3);
		const before = c.unproject(600, 450)!;
		c.around(600, 450, () => {
			c.mpp /= 3;
			c.bearing += 1;
		});
		expect(c.mpp).toBeCloseTo(125 / 3);
		const after = c.unproject(600, 450)!;
		expect(after[0]).toBeCloseTo(before[0]);
		expect(after[1]).toBeCloseTo(before[1]);
	});
});
