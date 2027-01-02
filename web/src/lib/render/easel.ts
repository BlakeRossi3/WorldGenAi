import {
	CustomBlending,
	GLSL3,
	Mesh,
	OrthographicCamera,
	PlaneGeometry,
	RawShaderMaterial,
	Scene,
	type IUniform,
	type WebGLRenderer,
	type WebGLRenderTarget
} from 'three';
import { noiseTexture } from './noise.ts';

/** The noise every shader reads. */
export const uNoise = { value: noiseTexture() };

/** A material of our own GLSL. */
export const material = (
	vertexShader: string,
	fragmentShader: string,
	uniforms: Record<string, IUniform>,
	options = {}
) =>
	new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms, ...options });

const vertexShader = /* glsl */ `
in vec3 position;
out vec2 vUV;
void main() {
	vUV = position.xy * 0.5 + 0.5;
	gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** A material that fills a texture; its fragment shader finds the place, 0 to 1 across, in `vUV`. */
export const picture = (fragmentShader: string, uniforms: Record<string, IUniform> = {}) =>
	material(
		vertexShader,
		fragmentShader,
		{ uNoise, ...uniforms },
		{ depthTest: false, depthWrite: false }
	);

/** Draws pictures into textures on the graphics card. */
export class Easel {
	private readonly scene = new Scene();
	private readonly canvas = new Mesh<PlaneGeometry, RawShaderMaterial>(new PlaneGeometry(2, 2));
	private readonly eye = new OrthographicCamera(); // the pictures ignore it

	constructor(private readonly renderer: WebGLRenderer) {
		this.canvas.frustumCulled = false;
		this.scene.add(this.canvas);
	}

	/** Fills `target` (the `slice` of it, if it is a solid one), or the canvas if null; a material that blends mixes into it. */
	paint(material: RawShaderMaterial, target: WebGLRenderTarget | null, slice = 0): void {
		this.canvas.material = material;
		this.renderer.setRenderTarget(target, slice);
		this.renderer.autoClear = material.blending !== CustomBlending;
		this.renderer.render(this.scene, this.eye);
		this.renderer.autoClear = true;
		this.renderer.setRenderTarget(null);
	}

	destroy(): void {
		this.canvas.geometry.dispose();
	}
}
