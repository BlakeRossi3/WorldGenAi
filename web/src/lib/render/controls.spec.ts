import { describe, expect, it } from 'vitest';
import { Camera, MAX_PITCH } from './camera.ts';
import { Controls, voyage } from './controls.ts';

/** Controls on a stand-in for the map element, and a way to send it events. */
function controls() {
	const handlers: Record<string, (e: object) => void> = {};
	const host = {
		addEventListener: (type: string, handler: (e: object) => void) => (handlers[type] = handler),
		setPointerCapture: () => {},
		getBoundingClientRect: () => ({ left: 0, top: 0 })
	};
	const camera = new Camera(1250);
	Object.assign(camera, { x: 800, y: 500, mpp: 125, width: 800, height: 600 });
	camera.update();
	const limits = { width: 1600, height: 1000, nearest: 0.08, farthest: 5000 };
	const c = new Controls(camera, host as unknown as HTMLElement, limits);
	const send = (type: string, e: object = {}) => handlers[type]({ preventDefault: () => {}, ...e });
	const finger = (type: string, pointerId: number, clientX: number, clientY: number, button = 0) =>
		send(type, { pointerId, clientX, clientY, button });
	const run = (seconds: number) => {
		for (let t = 0; t < seconds; t += 1 / 60) c.tick(1 / 60);
	};
	return { camera, c, send, finger, run };
}

describe('Controls', () => {
	it('drags the ground with the finger', () => {
		const { camera, finger } = controls();
		finger('pointerdown', 1, 400, 300);
		finger('pointermove', 1, 300, 340);
		expect([camera.x, camera.y]).toEqual([expect.closeTo(810), expect.closeTo(496)]);
	});

	it('zooms at the pointer, within its limits', () => {
		const { camera, send, run } = controls();
		const under = camera.unproject(600, 200)!;
		send('wheel', { deltaY: -450, deltaMode: 0, offsetX: 600, offsetY: 200 });
		run(2);
		expect(camera.mpp).toBeCloseTo(62.5, 1);
		expect(camera.unproject(600, 200)![0]).toBeCloseTo(under[0], 1);
		send('wheel', { deltaY: -45000, deltaMode: 0, offsetX: 600, offsetY: 200 });
		run(2);
		expect(camera.mpp).toBe(0.08);
	});

	it('pinches to zoom, twists to turn, and tilts with two fingers sliding together', () => {
		const pinch = controls();
		pinch.finger('pointerdown', 1, 300, 300);
		pinch.finger('pointerdown', 2, 500, 300);
		pinch.finger('pointermove', 1, 280, 300);
		pinch.finger('pointermove', 1, 200, 300);
		pinch.finger('pointermove', 2, 600, 300);
		expect(pinch.camera.mpp).toBeLessThan(75);
		expect(pinch.camera.bearing).toBe(0);
		expect(pinch.camera.pitch).toBe(0);
		pinch.finger('pointermove', 2, 550, 400); // clockwise: the ground turns with the fingers
		expect(pinch.camera.bearing).toBeLessThan(-0.1);

		const tilt = controls();
		tilt.finger('pointerdown', 1, 300, 400);
		tilt.finger('pointerdown', 2, 500, 400);
		for (let y = 396; y >= 300; y -= 4) {
			tilt.finger('pointermove', 1, 300, y);
			tilt.finger('pointermove', 2, 500, y);
		}
		expect(tilt.camera.pitch).toBeGreaterThan(0.5);
		expect(tilt.camera.mpp).toBe(125);
	});

	it('turns and tilts with the right button, never past the horizon', () => {
		const { camera, finger } = controls();
		finger('pointerdown', 1, 400, 300, 2);
		finger('pointermove', 1, 500, -900, 2);
		expect(camera.bearing).toBeCloseTo(0.6);
		expect(camera.pitch).toBe(MAX_PITCH);
	});

	it('flies the short way round', () => {
		const { camera, c, run } = controls();
		camera.bearing = 6;
		c.flyTo({ bearing: 0, pitch: 1 });
		run(0.2);
		expect(camera.bearing).toBeGreaterThan(6);
		run(2);
		expect(Math.cos(camera.bearing)).toBeCloseTo(1);
		expect(camera.pitch).toBeCloseTo(1);
	});

	it('keeps the view on the map', () => {
		const { camera, c } = controls();
		camera.x = -50;
		c.tick(0.01);
		expect(camera.x).toBe(0);
	});
});

describe('voyage', () => {
	it('begins and ends where it should, and goes higher the farther it is', () => {
		const tops = [5, 100, 1000].map((far) => {
			const way = voyage([10, 2], far);
			expect(way.at(0)[0]).toBeCloseTo(10);
			expect(way.at(0)[1]).toBeCloseTo(0);
			expect(way.at(way.length)[0]).toBeCloseTo(2);
			expect(way.at(way.length)[1]).toBeCloseTo(1);
			return Math.max(...[...Array(50).keys()].map((k) => way.at((k / 50) * way.length)[0]));
		});
		expect(tops[1]).toBeGreaterThan(tops[0]);
		expect(tops[2]).toBeGreaterThan(300);
		expect(voyage([10, 40], 0).at(voyage([10, 40], 0).length)[0]).toBeCloseTo(40);
	});

	it('is left out for those who want less motion', () => {
		const { camera, c, run } = controls();
		c.still = true;
		c.travel({ x: 300, y: 300, mpp: 3, pitch: 1 });
		run(0.01);
		expect([camera.x, camera.y].map(Math.round)).toEqual([300, 300]);
		expect(camera.mpp).toBeCloseTo(3);
		c.flyTo({ pitch: 0 });
		run(0.01);
		expect(camera.pitch).toBe(0);
	});

	it('is what travelling follows, until a finger stops it', () => {
		const { camera, c, finger, run } = controls();
		c.travel({ x: 300, y: 300, mpp: 3, pitch: 1 });
		expect(c.aim).toMatchObject({ x: 300, mpp: 3, width: camera.width });
		run(8);
		expect(c.aim).toBeUndefined();
		expect([camera.x, camera.y, camera.mpp, camera.pitch].map((v) => +v.toFixed(3))).toEqual([
			300, 300, 3, 1
		]);
		c.drift = 0.1;
		c.travel({ x: 900, y: 300, mpp: 3, pitch: 1 });
		run(1);
		finger('pointerdown', 1, 400, 300);
		const { x, bearing } = camera;
		run(1);
		expect([camera.x, camera.bearing]).toEqual([x, bearing]);
	});
});
