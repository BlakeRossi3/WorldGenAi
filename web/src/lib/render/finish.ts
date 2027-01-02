import {
	DepthTexture,
	Matrix4,
	RGFormat,
	Vector2,
	WebGLRenderTarget,
	type IUniform,
	type Scene,
	type WebGLRenderer
} from 'three';
import type { Camera } from './camera.ts';
import { cloudFragment, cloudiness } from './clouds.ts';
import { picture, type Easel } from './easel.ts';
import { lightLibrary, type Shared } from './space.ts';
import { wrapped } from './water.ts';

/** The glow is worked out this many times coarser than the picture, the shade in corners and the clouds this many. */
const [GLOW, SHADE, CLOUD] = [4, 2, 2];
/** What of its light a tree keeps in the shadow of others: they write no alpha of their own (alpha to coverage). */
const TREES = 0.5;

const header = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
out vec4 outColour;
uniform sampler2D uFrom;
`;

/** Where things are in the eye's space, by the depth of the picture: x right, y up, z towards the eye, metres. */
const depthLibrary = /* glsl */ `
uniform highp sampler2D uDepth;
uniform vec4 uLens; // half the view's width and height a metre off; the nearest and farthest it reaches
float away(vec2 uv) { return uLens.z * uLens.w / (uLens.w - textureLod(uDepth, uv, 0.0).r * (uLens.w - uLens.z)); }
vec3 spot(vec2 uv) { return vec3((2.0 * uv - 1.0) * uLens.xy, -1.0) * away(uv); }
// Noise that a blur of 4 x 4 pixels evens out.
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/** What sun.ts drew: what the sun can't see. */
const sunLibrary = /* glsl */ `
uniform highp sampler2DShadow uSunMap;
uniform mat4 uSunAt[2];
uniform vec2 uSunTexel;

// How much of the sun reaches p, by so many looks at the map.
float sunlit(vec3 p, int looks) {
	for (int k = 0; k < 2; k++) {
		float texel = k == 0 ? uSunTexel.x : uSunTexel.y;
		if (texel <= 0.0) break;
		vec3 q = (uSunAt[k] * vec4(p, 1.0)).xyz * 0.5 + 0.5;
		vec2 edge = min(q.xy, 1.0 - q.xy);
		if (min(edge.x, edge.y) < 0.004) continue;
		q.z -= length(vec3(uSunAt[k][0].z, uSunAt[k][1].z, uSunAt[k][2].z)) * 0.5 * (2.0 * texel + 0.1);
		float turn = 6.2832 * grain(gl_FragCoord.xy), sum = 0.0;
		for (int i = 0; i < looks; i++) {
			float a = turn + 2.39996 * float(i);
			vec2 at = q.xy + 1.7 * sqrt((float(i) + 0.5) / float(looks)) * vec2(cos(a), sin(a)) / 2048.0;
			sum += texture(uSunMap, vec3((clamp(at.x, 0.001, 0.999) + float(k)) * 0.5, at.y, q.z));
		}
		return sum / float(looks);
	}
	return 1.0;
}
`;

/** r: how much of the sky corners see: less between houses, under trees, at the foot of a wall. g: how much sunlit air a look passes. */
const shadeFragment = /* glsl */ `${header}
${depthLibrary}
${sunLibrary}
uniform float uDist, uBeams;
uniform float uPixel; // metres a pixel of the picture covers a metre off
void main() {
	// This is drawn coarser than the depth, so its pixels lie right between those: each look goes to the middle of one, or
	// rounding picks, and level ground seen aslant gets dark lines across it (RENDER-048).
	vec2 size = vec2(textureSize(uDepth, 0)), d = 1.0 / size, uv = (floor(vUV * size - 0.25) + 0.5) * d;
	vec3 p = spot(uv);
	if (-p.z > 0.9 * uLens.w) { outColour = vec4(1.0, 0.0, 0.0, 1.0); return; }
	// The way the surface faces, from the nearer neighbour on either side, so that edges don't bend it.
	vec3 e = spot(uv + vec2(d.x, 0.0)) - p, w = p - spot(uv - vec2(d.x, 0.0)), n = spot(uv + vec2(0.0, d.y)) - p, s = p - spot(uv - vec2(0.0, d.y));
	vec3 facing = normalize(cross(abs(e.z) < abs(w.z) ? e : w, abs(n.z) < abs(s.z) ? n : s));
	float reach = 34.0, around = reach * uPixel * -p.z, turn = 6.2832 * grain(gl_FragCoord.xy), hidden = 0.0;
	const int SAMPLES = 12;
	for (int k = 0; k < SAMPLES; k++) {
		float t = (float(k) + 0.5) / float(SAMPLES), a = turn + 2.39996 * float(k);
		vec3 way = spot((floor(uv * size + (1.5 + reach * t * t) * vec2(cos(a), sin(a))) + 0.5) * d) - p;
		float far = length(way);
		hidden += max(0.0, dot(way, facing) / (far + 1e-4) - 0.12) * clamp(1.6 - far / around, 0.0, 1.0);
	}
	float beams = 0.0;
	if (uBeams > 0.0) {
		const int STEPS = 10;
		float reached = min(1.0, 1.5 * uDist / -p.z); // the far end of the look: before it there is nothing but air
		for (int k = 0; k < STEPS; k++) beams += sunlit(p * (1.0 - reached * (float(k) + grain(gl_FragCoord.xy + 17.0)) / float(STEPS)), 1);
		beams *= min(1.0, -p.z / (1.5 * uDist)) / float(STEPS);
	}
	outColour = vec4(max(0.0, 1.0 - 1.9 * hidden / float(SAMPLES)), beams, 0.0, 1.0);
}
`;

/** Evens out the shade's grain, but not across an edge. */
const evenFragment = /* glsl */ `${header}
${depthLibrary}
void main() {
	vec2 d = 1.0 / vec2(textureSize(uFrom, 0));
	float here = away(vUV), all = 0.0;
	vec2 sum = vec2(0.0);
	for (int j = -2; j < 2; j++)
		for (int i = -2; i < 2; i++) {
			vec2 at = vUV + d * (vec2(i, j) + 0.5);
			float w = max(0.02, 1.0 - 40.0 * abs(away(at) / here - 1.0));
			sum += w * texture(uFrom, at).rg;
			all += w;
		}
	outColour = vec4(sum / all, 0.0, 1.0);
}
`;

/** The same for clouds; it moves them half a pixel. */
const boxFragment = /* glsl */ `${header}
void main() {
	vec2 d = 1.0 / vec2(textureSize(uFrom, 0));
	outColour = vec4(0.0);
	for (int k = 0; k < 4; k++) outColour += 0.25 * texture(uFrom, vUV + d * (vec2(k % 2, k / 2) * 2.0 - 1.5));
}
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

/** Metres a pixel from which water mirrors only the sky (water.ts). */
const MIRRORS = 6;

/** What water mirrors of the picture itself, by following the look on from it. */
const mirrorLibrary = /* glsl */ `
uniform float uMirror, uTime;
uniform mat4 uEye; // from the eye's space to the scene's
uniform vec2 uAt;  // the point looked at, metres east and south (periodic)
// The light l of water at p, with what it mirrors.
vec3 mirrored(vec3 l, vec3 p) {
	vec3 east = vec3(uEye[0].x, uEye[1].x, uEye[2].x), north = vec3(uEye[0].y, uEye[1].y, uEye[2].y), up = vec3(uEye[0].z, uEye[1].z, uEye[2].z);
	vec2 w = (uEye * vec4(p, 1.0)).xy + uAt * vec2(1.0, -1.0);
	// Ripples pull the picture up and down.
	float wide = max(1.0, -p.z / 60.0);
	vec2 q = w / wide;
	vec2 lap = vec2(sin(1.7 * q.x + 0.9 * q.y + 1.3 * uTime) + sin(4.1 * q.x - 2.3 * q.y - 2.1 * uTime), sin(1.9 * q.y - 0.6 * q.x + 1.1 * uTime) + sin(4.7 * q.y + 1.7 * q.x + 1.9 * uTime));
	vec3 look = normalize(p), n = normalize(up + 0.012 * (lap.x * east + lap.y * north));
	vec3 way = reflect(look, n);
	way -= min(dot(way, up) - 0.01, 0.0) * up;
	float t = 0.0, pace = -p.z * 0.012;
	for (int k = 0; k < 24; k++) {
		float last = t;
		t += pace * (k == 0 ? 0.3 + grain(gl_FragCoord.xy) : 1.0);
		vec3 at = p + t * way;
		vec2 uv = 0.5 - 0.5 * at.xy / (at.z * uLens.xy);
		if (at.z > -uLens.z || uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) break;
		float behind = -at.z - away(uv);
		// More water is no more than what the rays skim over.
		if (behind > 0.0 && behind < 3.0 * pace && textureLod(uFrom, uv, 0.0).a < 0.9) {
			for (int i = 0; i < 4; i++) {
				float half_ = 0.5 * (last + t);
				at = p + half_ * way;
				if (-at.z > away(0.5 - 0.5 * at.xy / (at.z * uLens.xy))) t = half_; else last = half_;
			}
			at = p + t * way;
			uv = 0.5 - 0.5 * at.xy / (at.z * uLens.xy);
			vec3 c = beyond(textureLod(uFrom, uv, 0.0).rgb);
			vec2 edge = smoothstep(vec2(0.0), vec2(0.08), min(uv, 1.0 - uv));
			float much = 0.02 + 0.98 * pow(1.0 - max(dot(-look, n), 0.0), 3.0);
			return mix(l, 0.9 * c * c, uMirror * much * edge.x * edge.y);
		}
		pace *= 1.2;
	}
	return l;
}
`;

/** Puts it all together. */
const finishFragment = /* glsl */ `${header}
${lightLibrary}
${depthLibrary}
${mirrorLibrary}
${sunLibrary}
uniform sampler2D uShade, uGlow, uClouds;
uniform float uShare, uDist, uCloudy, uBeams;
void main() {
	vec4 from = texture(uFrom, vUV);
	vec2 d = 1.0 / vec2(textureSize(uFrom, 0));
	vec3 p = spot(vUV), c = from.rgb;
	// Edges a little crisper, as a lens and a printer make them.
	vec3 around = 0.25 * (texture(uFrom, vUV + vec2(d.x, 0.0)).rgb + texture(uFrom, vUV - vec2(d.x, 0.0)).rgb + texture(uFrom, vUV + vec2(0.0, d.y)).rgb + texture(uFrom, vUV - vec2(0.0, d.y)).rgb);
	c = max(c + clamp(0.45 * (c - around), -0.06, 0.06), 0.0);
	vec3 l = beyond(c);
	l *= l;
	if (-p.z < 0.9 * uLens.w) {
		float water = smoothstep(0.9, 1.0, from.a);
		if (uMirror > 0.0 && water > 0.0) l = mix(l, mirrored(l, p), water);
		// Seen through less and less air the nearer it is.
		float clear = exp(-0.22 * clamp(uDist / 1200.0, 0.15, 1.0) * max(0.0, -p.z / uDist - 1.1));
		vec3 kept = mix(vec3(mix(pow(from.a, 0.8), 1.0, water)) * vec3(0.94, 1.0, 1.1), vec3(1.0), sunlit(p, 6));
		float sky = mix(1.0, texture(uShade, vUV).r, uShare);
		kept *= mix(vec3(sky), pow(vec3(sky), vec3(0.85, 1.0, 1.05)), 0.7);
		l *= mix(vec3(1.0), kept, clear * (1.0 - 0.8 * uNight * smoothstep(0.2, 0.7, max(l.r, l.g))));
	}
	if (uBeams > 0.0) {
		// Sunlight in the air, brightest towards the sun: between trees it falls in beams.
		float towards = dot(normalize(mat3(uEye) * p), SUN * vec3(1.0, -1.0, 1.0)), beam = 0.35 * texture(uShade, vUV).g * (0.1 + 0.9 * pow(0.5 + 0.5 * towards, 5.0));
		l = mix(l, mix(vec3(1.2, 1.06, 0.82), vec3(1.0, 0.72, 0.45), 2.0 * min(uNight, 0.5)), uShare * uBeams * (1.0 - smoothstep(0.5, 0.8, uNight)) * (1.0 - exp(-beam)));
	}
	if (uCloudy > 0.0) {
		vec4 cloud = texture(uClouds, vUV + 0.5 / vec2(textureSize(uClouds, 0)));
		l = l * cloud.a + 2.0 * cloud.rgb * cloud.rgb;
	}
	l += uShare * 0.6 * texture(uGlow, vUV).rgb;
	// Film: deep shadows, rolled off lights.
	float grey = dot(l, vec3(0.2, 0.7, 0.1));
	l = max(mix(vec3(grey), l, 1.04), 0.0);
	c = sqrt(l);
	c = mix(c, c * c * (3.0 - 2.0 * min(c, 1.0)), 0.35 * abs(1.0 - 2.0 * uNight)); // dusk is soft
	c += (grain(gl_FragCoord.xy + 31.0) - 0.5) / 255.0;
	outColour = vec4(c, 1.0);
}
`;

/**
 * The finish of the picture (RENDER-038), as games do it: the scene is drawn aside with its depth; from that come the
 * shadows (sun.ts), the shade in corners and the light spilling from what is brighter than white (RENDER-030); then all of
 * it goes on the canvas at full sharpness, however coarsely the scene was drawn.
 *
 * What is drawn leaves in the alpha which share of its light stays where the sun is hidden; above 0.9 it is water, which
 * keeps all, and mirrors what stands around it (RENDER-041).
 */
export class Finish {
	private readonly size = new Vector2();
	private readonly scene = new WebGLRenderTarget(1, 1, {
		samples: 4,
		depthTexture: new DepthTexture(1, 1)
	});
	private readonly shades = [1, 2].map(
		() => new WebGLRenderTarget(1, 1, { depthBuffer: false, format: RGFormat })
	);
	private readonly glows = [1, 2].map(() => new WebGLRenderTarget(1, 1, { depthBuffer: false }));
	private readonly clouds = [1, 2].map(() => new WebGLRenderTarget(1, 1, { depthBuffer: false }));
	private readonly uniforms;
	private readonly passes;

	constructor(
		private readonly easel: Easel,
		private readonly renderer: WebGLRenderer,
		shared: Shared,
		sun: Record<string, IUniform>
	) {
		this.uniforms = {
			...shared,
			...sun,
			uFrom: { value: null as unknown },
			uDepth: { value: this.scene.depthTexture },
			uLens: { value: [1, 1, 1, 1] },
			uPixel: { value: 1 },
			uStep: { value: [1, 0] },
			uShade: { value: this.shades[0].texture },
			uGlow: { value: this.glows[0].texture },
			uShare: { value: 0 },
			uClouds: { value: this.clouds[0].texture },
			uCloudy: { value: 0 },
			uMirror: { value: 0 },
			uBeams: { value: 0 },
			uEye: { value: new Matrix4() },
			uAt: { value: [0, 0] }
		};
		this.passes = {
			shade: picture(shadeFragment, this.uniforms),
			even: picture(evenFragment, this.uniforms),
			bright: picture(brightFragment, this.uniforms),
			blur: picture(blurFragment, this.uniforms),
			clouds: picture(cloudFragment(header, depthLibrary, lightLibrary), this.uniforms),
			box: picture(boxFragment, this.uniforms),
			finish: picture(finishFragment, this.uniforms)
		};
		renderer.setClearColor(0, TREES);
	}

	/** Draws `scene` at `scale` of the canvas's sharpness; `share` 0 to 1 of the shade and the glow. */
	draw(scene: Scene, camera: Camera, scale: number, share: number): void {
		const { renderer, uniforms, easel, size, passes } = this;
		const { view, x, y, metresPerUnit } = camera;
		renderer.getDrawingBufferSize(size).multiplyScalar(scale).round();
		if (this.scene.width !== size.x || this.scene.height !== size.y) {
			this.scene.setSize(size.x, size.y);
			for (const [targets, coarser] of [
				[this.shades, SHADE],
				[this.glows, GLOW],
				[this.clouds, CLOUD]
			] as const)
				for (const t of targets)
					t.setSize(Math.ceil(size.x / coarser), Math.ceil(size.y / coarser));
		}
		renderer.setRenderTarget(this.scene);
		renderer.render(scene, view);
		renderer.setRenderTarget(null);
		uniforms.uLens.value = [view.aspect / 3, 1 / 3, view.near, view.far];
		uniforms.uPixel.value = 2 / 3 / size.y;
		uniforms.uBeams.value =
			Math.min(1, Math.max(0, 1.5 - camera.mpp)) * Math.min(1, Math.max(0, 3 * camera.pitch - 2));
		if (share > 0.02) {
			easel.paint(passes.shade, this.shades[1]);
			uniforms.uFrom.value = this.shades[1].texture;
			easel.paint(passes.even, this.shades[0]);
			const [a, b] = this.glows;
			uniforms.uFrom.value = this.scene.texture;
			easel.paint(passes.bright, a);
			for (const step of [1, 2.5]) {
				[uniforms.uFrom.value, uniforms.uStep.value] = [a.texture, [step, 0]];
				easel.paint(passes.blur, b);
				[uniforms.uFrom.value, uniforms.uStep.value] = [b.texture, [0, step]];
				easel.paint(passes.blur, a);
			}
		}
		uniforms.uEye.value.copy(view.matrixWorld);
		uniforms.uAt.value = wrapped(x * metresPerUnit, y * metresPerUnit);
		uniforms.uMirror.value =
			Math.min(1, Math.max(0, 3 * camera.pitch - 1.5)) *
			Math.min(1, Math.max(0, 2 - (2 * camera.mpp) / MIRRORS));
		uniforms.uCloudy.value = cloudiness(camera);
		if (uniforms.uCloudy.value > 0) {
			easel.paint(passes.clouds, this.clouds[1]);
			uniforms.uFrom.value = this.clouds[1].texture;
			easel.paint(passes.box, this.clouds[0]);
		}
		[uniforms.uFrom.value, uniforms.uShare.value] = [this.scene.texture, share > 0.02 ? share : 0];
		easel.paint(passes.finish, null);
	}

	destroy(): void {
		this.scene.depthTexture!.dispose();
		for (const each of [this.scene, ...this.shades, ...this.glows, ...this.clouds]) each.dispose();
		for (const pass of Object.values(this.passes)) pass.dispose();
	}
}
