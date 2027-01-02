import { LinearFilter, RedFormat, RepeatWrapping, WebGL3DRenderTarget } from 'three';
import type { Camera } from './camera.ts';
import { picture, type Easel } from './easel.ts';
import { PERIOD } from './water.ts';

/** Side of the texture of puffs, texels, and what it spans, metres (a whole number of them in PERIOD). */
const [SIDE, SPAN] = [64, 4096];

/** Billows within billows, round on the outside, which repeat every way: one slice. */
const puffFragment = /* glsl */ `
precision highp float;
in vec2 vUV;
out vec4 outColour;
uniform float uSlice;
vec3 hash33(vec3 p) {
	p = fract(p * vec3(0.1031, 0.1030, 0.0973));
	p += dot(p, p.yxz + 33.33);
	return fract((p.xxy + p.yxx) * p.zyx);
}
float billows(vec3 p, float wrap) {
	vec3 i = floor(p), f = p - i;
	float near = 1.0;
	for (int k = 0; k < 27; k++) {
		vec3 o = vec3(k % 3, k / 3 % 3, k / 9) - 1.0, d = o + hash33(mod(i + o, wrap) + wrap) - f;
		near = min(near, dot(d, d));
	}
	return 1.0 - sqrt(near);
}
void main() {
	vec3 p = vec3(vUV, uSlice);
	outColour = vec4(0.55 * billows(4.0 * p, 4.0) + 0.3 * billows(9.0 * p, 9.0) + 0.15 * billows(20.0 * p, 20.0));
}
`;

/** The texture of puffs, drawn once. */
export function puffTexture(easel: Easel): WebGL3DRenderTarget {
	const target = new WebGL3DRenderTarget(SIDE, SIDE, SIDE, {
		depthBuffer: false,
		format: RedFormat,
		minFilter: LinearFilter,
		wrapS: RepeatWrapping,
		wrapT: RepeatWrapping
	});
	target.texture.wrapR = RepeatWrapping;
	const material = picture(puffFragment, { uSlice: { value: 0 } });
	for (let k = 0; k < SIDE; k++) {
		material.uniforms.uSlice.value = (k + 0.5) / SIDE;
		easel.paint(material, target, k);
	}
	material.dispose();
	return target;
}

const smooth = (a: number, b: number, t: number) => {
	const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
	return u * u * (3 - 2 * u);
};

/** How much cloud stands in a view, 0 to 1: none over a map seen from above, nor from so far that heaps of cloud would look like crumbs, nor from below. */
export const cloudiness = ({ pitch, mpp }: Camera) =>
	smooth(0.45, 1, pitch) * smooth(3, 8, mpp) * (1 - smooth(25, 90, mpp));

/**
 * Clouds that stand in the air (RENDER-040), over the shadows clouds() in water.ts lays on the ground: heaps with flat feet,
 * marched through from the eye. The colour is a root of light, over CLOUD_LIGHT; the alpha what shines through.
 */
export const cloudFragment = (header: string, eyes: string, light: string) => /* glsl */ `${header}
precision highp sampler3D;
${light}
${eyes}
uniform sampler2D uWeather;
uniform sampler3D uPuffs;
uniform mat4 uEye; // from the eye's space to the scene's
uniform vec2 uAt;  // the point looked at, metres east and south (periodic)
uniform float uCloudy, uDist, uLift, uDrift;
const float FOOT = 1500.0, DEEP = 1700.0;

// How thick cloud is at p (metres east, south and, untold by uLift, up), where 'cover' of it may be.
float cloud(vec3 p, float cover, float fray) {
	float h = (p.z - FOOT) / DEEP;
	if (h <= 0.0 || h >= 1.0) return 0.0;
	vec2 drift = vec2(0.92, 0.39) * uDrift;
	float over = cover * texture(uWeather, (p.xy - NOON.xy / NOON.z * p.z - drift) / ${PERIOD}.0).r;
	if (over < 0.3) return 0.0;
	// From high up small puffs would be specks, so larger ones take over.
	vec3 at = vec3(p.xy - drift, p.z) / ${SPAN}.0;
	float puffs = mix(texture(uPuffs, at).r, texture(uPuffs, 0.25 * at + 0.37).r, smoothstep(8000.0, 40000.0, uDist));
	float thick = over * (1.0 - 0.75 * h * h) - 1.15 * (1.0 - puffs) - 0.08;
	if (thick <= 0.0) return 0.0;
	if (fray > 0.0) thick -= fray * (1.0 - texture(uPuffs, 5.0 * at).r) * exp(-6.0 * thick); // frayed at the edge
	return clamp(6.0 * thick, 0.0, 1.0) * smoothstep(0.0, 0.1, h);
}

void main() {
	outColour = vec4(0.0, 0.0, 0.0, 1.0);
	vec3 ray = mat3(uEye) * vec3((2.0 * vUV - 1.0) * uLens.xy, -1.0) * vec3(1.0, -1.0, 1.0), eye = vec3(uEye[3].x, -uEye[3].y, uEye[3].z);
	ray.z /= uLift;
	eye.z /= uLift;
	float far = away(vUV), a = (FOOT - eye.z) / ray.z, b = (FOOT + DEEP - eye.z) / ray.z;
	if (far > 0.9 * uLens.w) far = max(far, 70000.0);
	float from = max(min(a, b), 0.0), to = min(max(a, b), far);
	to = min(to, from + 16000.0);
	if (from >= to) return;
	const int STEPS = 44;
	float pace = (to - from) / float(STEPS), metres = length(ray), through = 1.0, fray = 0.45 * smoothstep(500.0, 200.0, pace * metres);
	float middle = smoothstep(0.9, 0.3, length((2.0 * vUV - 1.0) * vec2(uLens.x / uLens.y, 1.0)));
	vec3 sum = vec3(0.0), way = normalize(ray);
	float towards = dot(way, SUN), forward = 0.75 + 0.6 * pow(0.5 + 0.5 * towards, 6.0);
	vec3 air_ = haze(way.xy);
	air_ *= air_;
	for (int k = 0; k < STEPS && through > 0.02; k++) {
		float t = from + (float(k) + grain(gl_FragCoord.xy)) * pace, d = t / uDist;
		// They stand behind what is looked at, a few to its sides, none before it.
		float cover = uCloudy * smoothstep(0.7, 1.3, d + 0.3 * (1.0 - middle));
		vec3 p = eye + t * ray;
		p.xy += uAt;
		float thick = cloud(p, cover, fray);
		if (thick <= 0.0) continue;
		float above = 1.2 * cloud(p + 130.0 * SUN, cover, 0.0) + 2.4 * cloud(p + 420.0 * SUN, cover, 0.0) + 0.4 * thick;
		float sun = max(exp(-1.1 * above), 0.55 * exp(-0.3 * above)) * forward, h = (p.z - FOOT) / DEEP;
		vec3 c = 1.15 * SUNLIGHT * sun + mix(vec3(0.27, 0.31, 0.38), vec3(0.42, 0.5, 0.62), h);
		c = mix(air_, c, exp(-0.2 * max(0.0, t / max(uDist, 14000.0) - 1.0) * vec3(0.8, 1.0, 1.3)));
		float kept = exp(-0.005 * thick * pace * metres);
		sum += through * (1.0 - kept) * c;
		through *= kept;
	}
	if (through > 0.995) return;
	vec3 c = sqrt(sum / (1.0 - through));
	if (uNight > 0.0) c = hour(c);
	outColour = vec4(sqrt(c * c * (1.0 - through) / 2.0), through);
}
`;
