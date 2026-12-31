import {
	DepthTexture,
	LessEqualCompare,
	LinearFilter,
	Matrix4,
	OrthographicCamera,
	RedFormat,
	Vector3,
	WebGLRenderTarget,
	type Scene,
	type WebGLRenderer
} from 'three';
import type { Camera } from './camera.ts';
import type { Shared } from './space.ts';

/** What stands on the ground and hides the sun: the layer of the trees and the houses. */
export const CASTS = 1;
/** Side of one map of shadows, texels. */
const SIDE = 2048;
/** Metres a pixel from which nothing is drawn that stands up. */
const FARTHEST = 10;
/** How far the sun may climb or sink before shadows follow: a quarter of a degree. */
const UNSEEN = 0.004;
const ACROSS = new Vector3(Math.SQRT1_2, Math.SQRT1_2, 0);

/** The stretches of ground a view from `pitch` sees, near and far, as distances to them in view distances; one if both would be alike. */
export function stretches(pitch: number): [number, number][] {
	const slant = Math.tan(pitch) / 3; // the view's half height has a tangent of 1/3
	const near = 1 / (1 + slant);
	const far = slant < 0.875 ? 1 / (1 - slant) : 8;
	const middle = near * Math.min(3, Math.sqrt(far / near));
	return far / near < 2
		? [[near, far]]
		: [
				[near, middle],
				[middle, far]
			];
}

/** What a map of shadows covers: `size` metres around (u, v) in the world as the sun sees it, and how it was drawn, about `home`. */
interface Map {
	home: Vector3;
	u: number;
	v: number;
	size: number;
	matrix: Matrix4;
}

/**
 * The shadows the sun casts (RENDER-038): trees and houses drawn as the sun sees them, once for the ground near the eye
 * and once for that beyond. finish.ts looks up in it what the sun can't see.
 */
export class Sun {
	private readonly target = new WebGLRenderTarget(2 * SIDE, SIDE, {
		format: RedFormat,
		depthTexture: new DepthTexture(2 * SIDE, SIDE)
	});
	private readonly eye = new OrthographicCamera();
	private readonly maps: (Map | undefined)[] = [undefined, undefined];
	/** The way to the sun: east, north, up; and up in its picture. */
	private readonly way = new Vector3();
	private readonly along = new Vector3();
	readonly uniforms = {
		uSunMap: { value: this.target.depthTexture },
		/** From the eye's space to each map's, and metres to a texel there, 0 if it isn't in use. */
		uSunAt: { value: [new Matrix4(), new Matrix4()] },
		uSunTexel: { value: [0, 0] }
	};

	constructor(
		private readonly renderer: WebGLRenderer,
		private readonly scene: Scene,
		private readonly shared: Shared
	) {
		const map = this.target.depthTexture!;
		map.compareFunction = LessEqualCompare;
		map.minFilter = map.magFilter = LinearFilter;
		this.target.scissorTest = true;
		renderer.initRenderTarget(this.target); // finish.ts reads it even before anything is drawn
		this.eye.layers.set(CASTS);
	}

	/** Readies the shadows `camera` can see. They are drawn anew only once the view leaves what the maps cover, or when `stale`. */
	draw(camera: Camera, stale: boolean): void {
		const { uSunAt, uSunTexel } = this.uniforms;
		uSunTexel.value = [0, 0];
		if (camera.mpp > FARTHEST) return;
		const [east, south, up] = this.shared.uSun.value;
		if (Math.abs(up - this.way.z) > UNSEEN) {
			stale = true;
			this.eye.up.copy(this.along.crossVectors(this.way.set(east, -south, up), ACROSS));
		}
		stretches(camera.pitch).forEach(([near, far], k) => {
			const [left, right, low, high] = this.box(camera, near, far);
			const home = new Vector3(camera.x, -camera.y, 0).multiplyScalar(camera.metresPerUnit);
			// Where in the world its middle is, and how much ground is needed around that.
			const u = home.dot(ACROSS) + (left + right) / 2;
			const v = home.dot(this.along) + (low + high) / 2;
			const need = Math.max(right - left, high - low);
			let map = this.maps[k];
			const off = map && need / 2 + Math.max(Math.abs(map.u - u), Math.abs(map.v - v));
			if (stale || !map || off! > map.size / 2 || map.size > 2.5 * need)
				map = this.maps[k] = this.cast(camera, k, home, u, v, 1.3 * need);
			uSunAt.value[k]
				.copy(map.matrix)
				.multiply(new Matrix4().makeTranslation(home.sub(map.home)))
				.multiply(camera.view.matrixWorld);
			uSunTexel.value[k] = map.size / SIDE;
		});
	}

	/** Draws map `k`, `size` metres across around (u, v) in the world as the sun sees it. */
	private cast(camera: Camera, k: number, home: Vector3, u: number, v: number, size: number): Map {
		const { eye, target, renderer, shared } = this;
		const middle = new Vector3()
			.addScaledVector(ACROSS, u - home.dot(ACROSS))
			.addScaledVector(this.along, v - home.dot(this.along));
		const deep = 6 * size + 12000;
		eye.position.copy(middle).addScaledVector(this.way, deep / 2);
		eye.lookAt(middle);
		[eye.left, eye.right, eye.bottom, eye.top] = [-size / 2, size / 2, -size / 2, size / 2];
		[eye.near, eye.far] = [0, deep];
		eye.updateProjectionMatrix();
		eye.updateMatrixWorld(true);
		target.viewport.set(k * SIDE, 0, SIDE, SIDE);
		target.scissor.set(k * SIDE, 0, SIDE, SIDE);
		shared.uCast.value = [...camera.view.position.toArray(), 1];
		renderer.setRenderTarget(target);
		renderer.render(this.scene, eye);
		renderer.setRenderTarget(null);
		shared.uCast.value = [0, 0, 0, 0];
		const matrix = new Matrix4().multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
		return { home: home.clone(), u, v, size, matrix };
	}

	/** The ground seen from `near` to `far` view distances off, as the sun sees it: left, right, low and high, metres from the point looked at. */
	private box({ view, distance, pitch }: Camera, near: number, far: number): number[] {
		const [right, up, back] = [new Vector3(), new Vector3(), new Vector3()];
		view.matrixWorld.extractBasis(right, up, back);
		const out = [Infinity, -Infinity, Infinity, -Infinity];
		for (const [away, end] of [
			[near, -1],
			[far, 1]
		]) {
			const y = pitch < 0.01 ? end / 3 : (1 - 1 / away) / Math.tan(pitch);
			for (const x of [-1, 1])
				for (const h of [-1, 1]) {
					const at = new Vector3()
						.addScaledVector(right, (x * view.aspect) / 3)
						.addScaledVector(up, y)
						.sub(back)
						.multiplyScalar(away * distance)
						.add(view.position);
					at.z += 0.12 * h * away * distance; // the ground isn't level
					const [u, v] = [at.dot(ACROSS), at.dot(this.along)];
					[out[0], out[1]] = [Math.min(out[0], u), Math.max(out[1], u)];
					[out[2], out[3]] = [Math.min(out[2], v), Math.max(out[3], v)];
				}
		}
		return out;
	}

	destroy(): void {
		this.target.depthTexture!.dispose();
		this.target.dispose();
	}
}
