import {
	AdditiveBlending,
	FramebufferTexture,
	LinearFilter,
	Vector2,
	WebGLRenderTarget,
	type WebGLRenderer
} from 'three';
import { picture, type Easel } from './easel.ts';
import { lightLibrary } from './space.ts';

/** The glow is worked out this many times coarser than the picture. */
const COARSER = 4;

const header = /* glsl */ `
precision highp float;
in vec2 vUV;
out vec4 outColour;
uniform sampler2D uFrom;
`;

/** What is brighter than white, of 4 x 4 pixels. */
const brightFragment = /* glsl */ `${header}
${lightLibrary}
void main() {
	vec2 d = 1.0 / vec2(textureSize(uFrom, 0));
	vec3 sum = vec3(0.0);
	for (int k = 0; k < 4; k++) {
		vec3 c = beyond(texture(uFrom, vUV + d * vec2(k % 2 * 2 - 1, k / 2 * 2 - 1)).rgb);
		sum += c * smoothstep(1.05, 1.4, max(c.r, max(c.g, c.b)));
	}
	outColour = vec4(0.25 * sum, 1.0);
}
`;

/** A blur along uStep: thirteen texels in seven reads. */
const blurFragment = /* glsl */ `${header}
uniform vec2 uStep;
void main() {
	vec2 d = uStep / vec2(textureSize(uFrom, 0));
	vec3 sum = 0.2 * texture(uFrom, vUV).rgb;
	for (int k = -1; k <= 1; k += 2) {
		float s = float(k);
		sum += 0.24 * texture(uFrom, vUV + 1.45 * s * d).rgb + 0.12 * texture(uFrom, vUV + 3.4 * s * d).rgb + 0.04 * texture(uFrom, vUV + 5.3 * s * d).rgb;
	}
	outColour = vec4(sum, 1.0);
}
`;

const addFragment = /* glsl */ `${header}
uniform float uShare;
void main() { outColour = vec4(texture(uFrom, vUV).rgb, uShare); }
`;

/**
 * Light spilling from what is brighter than white - lava, the sun on water, fresh snow facing it - over what is around it
 * (RENDER-030). It works on a copy of the finished picture, so the picture itself is drawn as ever, smooth edges and all.
 */
export class Glow {
	private readonly size = new Vector2();
	private readonly uniforms = {
		uFrom: { value: null as unknown },
		uStep: { value: [1, 0] },
		uShare: { value: 0 }
	};
	private readonly bright = picture(brightFragment, this.uniforms);
	private readonly blur = picture(blurFragment, this.uniforms);
	private readonly add = picture(addFragment, this.uniforms);
	private readonly targets = [1, 2].map(() => new WebGLRenderTarget(1, 1, { depthBuffer: false }));
	private copy = new FramebufferTexture(1, 1);

	constructor(
		private readonly easel: Easel,
		private readonly renderer: WebGLRenderer
	) {
		this.add.blending = AdditiveBlending;
		this.add.transparent = true;
	}

	/** Adds the glow to the picture on the canvas; `share` 0 to 1. */
	draw(share: number): void {
		const { renderer, uniforms, copy, size } = this;
		renderer.getDrawingBufferSize(size);
		if (copy.image.width !== size.x || copy.image.height !== size.y) {
			copy.dispose();
			this.copy = new FramebufferTexture(size.x, size.y);
			this.copy.minFilter = this.copy.magFilter = LinearFilter;
			for (const t of this.targets)
				t.setSize(Math.ceil(size.x / COARSER), Math.ceil(size.y / COARSER));
		}
		renderer.copyFramebufferToTexture(this.copy);
		const [a, b] = this.targets;
		uniforms.uFrom.value = this.copy;
		this.easel.paint(this.bright, a);
		for (const step of [1, 2.5]) {
			[uniforms.uFrom.value, uniforms.uStep.value] = [a.texture, [step, 0]];
			this.easel.paint(this.blur, b);
			[uniforms.uFrom.value, uniforms.uStep.value] = [b.texture, [0, step]];
			this.easel.paint(this.blur, a);
		}
		[uniforms.uFrom.value, uniforms.uShare.value] = [a.texture, 0.6 * share];
		renderer.autoClear = false;
		this.easel.paint(this.add, null);
		renderer.autoClear = true;
	}

	destroy(): void {
		this.copy.dispose();
		for (const each of [...this.targets, this.bright, this.blur, this.add]) each.dispose();
	}
}
