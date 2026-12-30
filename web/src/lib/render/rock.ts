import { LinearMipmapLinearFilter, RepeatWrapping, WebGLRenderTarget } from 'three';
import { picture, type Easel } from './easel.ts';
import { cellLibrary } from './cellular.ts';
import { library } from './water.ts';

/** Side of the texture of rock, pixels. */
const ROCK_SIDE = 1024;

/**
 * The country's stone, by a value that wanders from region to region (about -0.5 to 0.5): dark basalt, grey limestone, tan
 * sandstone; red in the desert.
 */
export const stoneLibrary = /* glsl */ `
vec3 countryStone(float region, float arid) {
	vec3 c = mix(vec3(0.541, 0.522, 0.502), vec3(0.592, 0.541, 0.475), smoothstep(0.02, 0.22, region));
	return mix(mix(c, vec3(0.412, 0.4, 0.4), 1.0 - smoothstep(-0.28, -0.08, region)), vec3(0.663, 0.412, 0.29), 0.85 * arid);
}
`;

/** Reads the texture of rock. */
export const rockLibrary = /* glsl */ `
uniform sampler2D uRock;
// How rock's face tilts at p on it (metres; xy, along p's axes) and how light it is (z, dark in cracks), from rockFragment's
// blocks: a few to a few dozen pixels large, at any distance. Of two copies, one four times the size of the other, each
// changes its size by sixteen where only the other shows, so the graphics card can choose how sharp to read them, and
// a little sharper than it would, for faces seen from the side.
vec3 facets(vec2 p, float pixel) {
	float level = 0.25 * log2(300.0 * pixel), t = smoothstep(0.42, 0.58, 2.0 * abs(level - floor(level + 0.5)));
	vec3 face = vec3(-0.5);
	if (t < 1.0) face += (1.0 - t) * texture(uRock, p / exp2(4.0 * floor(level + 0.5)), -0.8).rgb;
	if (t > 0.0) face += t * texture(uRock, p / exp2(4.0 * floor(level) + 2.0) + 0.37, -0.8).rgb;
	return face / sqrt(1.0 - 2.0 * t * (1.0 - t));
}
`;

/** Blocks of rock within blocks, each a face tilted its own way, with cracks between: a normal map that repeats. */
const rockFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
out vec4 outColour;
float wrap;
${library}
${cellLibrary('mod(i + o, wrap)')}
void main() {
	vec2 tilt = vec2(0.0);
	float tone = 0.0;
	for (int k = 0; k < 6; k++) {
		wrap = floor(6.0 * pow(2.2, float(k)));
		float bends = floor(0.7 * wrap);
		vec2 bend = vec2(pnoise(vUV * bends, bends), pnoise(vUV * bends + 0.5, bends));
		vec4 q = cells(vUV * wrap + 0.3 * bend);
		float turn = 40.0 * q.w;
		float weight = 1.4 * pow(0.8, float(k)); // broad faces tell more than the grit on them
		tilt += weight * (0.55 * vec2(cos(turn), sin(turn)) - 0.8 * q.yz * (0.5 + 0.5 * fract(q.w * 5.3)));
		tone += 0.7 * q.w + 0.6 * smoothstep(0.0, 0.14, q.x) - 0.48; // which leaves the average alone
	}
	outColour = vec4(0.5 + 0.2 * vec3(tilt, tone), 1.0);
}
`;

/** The texture of rock, drawn once. */
export function rockTexture(easel: Easel): WebGLRenderTarget {
	const target = new WebGLRenderTarget(ROCK_SIDE, ROCK_SIDE, {
		depthBuffer: false,
		generateMipmaps: true,
		minFilter: LinearMipmapLinearFilter,
		wrapS: RepeatWrapping,
		wrapT: RepeatWrapping
	});
	const material = picture(rockFragment);
	easel.paint(material, target);
	material.dispose();
	return target;
}

/** Draws quarries (TIME-020) in the ground's place: needs stoneLibrary, rockLibrary, pastLibrary and airLibrary. */
export const quarryLibrary = /* glsl */ `
uniform vec4 uPit;      // see Shared
uniform vec3 uPitSize;
uniform vec2 uPitStone;
const float BENCHES = 4.0;
// The pit has eight sides, in pairs that face each other: the way a pair faces; and, on step k, where their middle is and how far from it both are.
vec2 facing(int pair) { float a = 0.785398 * float(pair) + 0.25 * hash22(uPitStone + float(pair)).x; return vec2(cos(a), sin(a)); }
vec2 sides(int pair, float k, float grown) {
	vec2 h = hash22(uPitStone + vec2(pair, k + 9.0));
	float far = length(uPitSize.xy * facing(pair)) * ((pair & 1) == 0 ? 1.0 : 1.08) * sqrt(grown);
	return vec2(0.06 * far * h.x, far * (1.0 - 0.2 * k + 0.05 * h.y));
}
bool within(vec2 q, float k, float grown) {
	for (int pair = 0; pair < 4; pair++) {
		vec2 side = sides(pair, k, grown);
		if (abs(dot(q, facing(pair)) - side.x) > side.y) return false;
	}
	return true;
}
// The ground c at p, metres from the point looked at, where it rises by 'rise'; or the quarry there, by following the look down
// from step to step: it is as deep as it looks, though the ground it is drawn on is flat. 'grown': 0 to 1.
vec3 quarry(vec3 c, vec2 p, vec2 rise, float grown) {
	mat2 turn = mat2(uPit.z, -uPit.w, uPit.w, uPit.z); // to along and across
	p -= uPit.xy;
	vec2 q = turn * p;
	vec3 stone = countryStone(uPitStone.x, uPitStone.y);
	if (!within(q + 0.6 * vec2(noiseAt(p, 5.0), noiseAt(p + 40.0, 5.0)), 0.0, grown)) {
		float off = length(max(abs(q) - uPitSize.xy * sqrt(grown), 0.0)) + 12.0 * noiseAt(p, 7.0);
		return mix(c, 0.95 * stone, 0.75 * smoothstep(20.0, 1.0, off)); // dust all around
	}
	vec3 ray = -normalize(vView), n = vec3(0.0, 0.0, 1.0), sun = vec3(turn * SUN.xy, SUN.z);
	ray = vec3(turn * ray.xy, min(ray.z - dot(rise, ray.xy), -0.02));
	float high = uPitSize.z / BENCHES, z = 0.0;
	for (float k = 0.0; k < BENCHES && within(q, k, grown); k++) {
		float t = high / -ray.z;
		for (int pair = 0; pair < 4; pair++) {
			vec2 way = facing(pair), side = sides(pair, k, grown);
			float speed = dot(ray.xy, way), to = (side.x + sign(speed) * side.y - dot(q, way)) / speed;
			if (to < t) (t = to, n = vec3(-sign(speed) * way, 0.0));
		}
		q += t * ray.xy;
		z += t * ray.z;
		if (n.z < 0.5) break;
	}
	// Beds of rock with wedge marks down the faces; dust and rubble on the steps.
	float pixel = max(uMpp * vAway, 0.01), light = 1.0;
	float along = dot(q, vec2(-n.y, n.x));
	if (n.z > 0.5) {
		vec3 f = facets(q, pixel);
		light = 0.95 + 0.5 * f.z + 0.1 * noiseAt(q, 6.0);
		n = normalize(n + vec3(1.2 * f.xy, 0.0));
	} else {
		float bed = floor(z / 0.75), block = floor((along + 2.7 * fract(bed * 0.618)) / 2.2);
		vec3 f = facets(vec2(along, z), pixel);
		light = (0.92 + 0.16 * fract(43.0 * sin(bed * 12.9 + block * 78.2))) * (1.0 + 0.7 * f.z);
		light *= 1.0 - 0.28 * smoothstep(0.4, 0.05, pixel) * max(smoothstep(0.44, 0.5, abs(fract(z / 0.75) - 0.5)), smoothstep(0.47, 0.5, abs(fract((along + 2.7 * fract(bed * 0.618)) / 2.2) - 0.5)));
	}
	// In the sun if the way there passes the edge of every step above.
	float shade = 1.0;
	for (float s = 0.0; s < BENCHES; s++) {
		float up = -s * high - z;
		if (up > 0.01 && !within(q + 0.05 * n.xy + sun.xy * up / sun.z, s, grown)) shade = 0.0;
	}
	vec3 fall = daylight(dot(n, sun), n.z, shade, 1.0 + 0.4 * z / uPitSize.z) + 0.12 * (1.0 - shade); // and what the sunlit faces throw back
	return stone * light * sqrt(1.2 * fall);
}
`;
