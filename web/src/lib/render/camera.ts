import { Matrix4, PerspectiveCamera, Vector3 } from 'three';

/** Vertical field of view whose half-angle has a tangent of 1/3 (36.9°), as map apps use: little distortion. */
const HALF_TANGENT = 1 / 3;
/** Steepest tilt from straight down, radians (72°): the horizon just shows. */
export const MAX_PITCH = 1.257;

/**
 * Where the view looks from (D-033): a point on the ground (map units), the width of a screen pixel there (metres), the
 * tilt from straight down and the compass bearing of the screen's top. With no tilt it is an ordinary map.
 *
 * Space for drawing is metres east, north and up from that point on the ground, at sea level, so numbers stay small
 * enough for 32-bit floats anywhere on the map.
 */
export class Camera {
	/** The point looked at, map units. */
	x = 0;
	y = 0;
	/** Metres per screen (CSS) pixel at that point. */
	mpp = 1000;
	pitch = 0;
	bearing = 0;
	/** Drawn height of the ground at that point above sea level, metres (exaggerated as `lift` says). */
	ground = 0;
	/** Screen size, CSS pixels. */
	width = 1;
	height = 1;

	/** The three.js camera, placed by update(). */
	readonly view = new PerspectiveCamera((2 * Math.atan(HALF_TANGENT) * 180) / Math.PI);
	private readonly matrix = new Matrix4();
	private readonly inverse = new Matrix4();

	constructor(readonly metresPerUnit: number) {
		this.view.matrixAutoUpdate = false;
	}

	/** Metres from the eye to the point looked at. */
	get distance(): number {
		return (this.height / 2) * (this.mpp / HALF_TANGENT);
	}

	/** Vertical exaggeration: true heights up to 30 m a pixel, growing to 6x when a mountain is a few pixels wide. */
	get lift(): number {
		return Math.min(6, Math.max(1, Math.sqrt(this.mpp / 30)));
	}

	/** Places the three.js camera; call after changing anything above. */
	update(): void {
		const { view, pitch, bearing, distance } = this;
		const [sin, cos] = [Math.sin(bearing), Math.cos(bearing)];
		const back = distance * Math.sin(pitch);
		view.aspect = this.width / this.height;
		view.near = distance * 0.02;
		view.far = distance * 40;
		view.updateProjectionMatrix();
		view.position.set(-sin * back, -cos * back, this.ground + distance * Math.cos(pitch));
		// The screen's up: north turned by the bearing, tipped towards the sky as the view tilts.
		view.up.set(sin * Math.cos(pitch), cos * Math.cos(pitch), Math.sin(pitch));
		view.lookAt(0, 0, this.ground);
		view.updateMatrix();
		view.updateMatrixWorld(true);
		this.matrix.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse);
		this.inverse.copy(this.matrix).invert();
	}

	/** Map position of screen point (sx, sy) on the level of the point looked at; null at or above the horizon. */
	unproject(sx: number, sy: number): [number, number] | null {
		const at = new Vector3((2 * sx) / this.width - 1, 1 - (2 * sy) / this.height, 0.5);
		const eye = this.view.position;
		const ray = at.applyMatrix4(this.inverse).sub(eye);
		if (ray.z > -1e-3 * ray.length()) return null;
		const t = (this.ground - eye.z) / ray.z;
		return [
			this.x + (eye.x + ray.x * t) / this.metresPerUnit,
			this.y - (eye.y + ray.y * t) / this.metresPerUnit
		];
	}

	/** Screen position of map point (x, y) at drawn height `up` (metres), and its distance in view distances; null behind the eye. */
	project(x: number, y: number, up: number): [number, number, number] | null {
		const p = new Vector3(
			(x - this.x) * this.metresPerUnit,
			(this.y - y) * this.metresPerUnit,
			up
		).applyMatrix4(this.view.matrixWorldInverse);
		const away = -p.z / this.distance;
		if (away < 0.02) return null;
		p.applyMatrix4(this.view.projectionMatrix);
		return [((p.x + 1) / 2) * this.width, ((1 - p.y) / 2) * this.height, away];
	}

	/** Applies `change`, then moves the view so the ground under screen point (sx, sy) stays under it. */
	around(sx: number, sy: number, change: () => void): void {
		const before = this.unproject(sx, sy);
		change();
		this.update();
		const after = before && this.unproject(sx, sy);
		if (before && after) this.move(before[0] - after[0], before[1] - after[1]);
	}

	/** Moves the point looked at by (dx, dy) map units. */
	move(dx: number, dy: number): void {
		this.x += dx;
		this.y += dy;
		this.update();
	}
}
