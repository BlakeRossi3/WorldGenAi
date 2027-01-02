import type { IUniform, Texture } from 'three';
import { BORDER } from '#lib/data/tiles.ts';

/* Puts things on the ground in the view (D-033): GLSL shared by land, water and trees. */

/** Uniforms every material shares: the camera's scale, exaggeration and haze, the water's clock, and the textures of rock, foliage and waves. */
export type Shared = Record<
	'uTime' | 'uDrift' | 'uNight' | 'uDawn' | 'uMpp' | 'uFlow' | 'uDist' | 'uLift' | 'uSharp',
	IUniform<number>
> &
	Record<
		| 'uNoise'
		| 'uRock'
		| 'uScan'
		| 'uRelief'
		| 'uBoughs'
		| 'uGrass'
		| 'uFoliage'
		| 'uPuffs'
		| 'uWeather'
		| 'uSwell'
		| 'uChop'
		| 'uLava',
		IUniform<Texture | null>
	> & {
		/** The nearest crater that has erupted within memory: metres east and south of the point looked at, and its rim's height, or 0 if there is none. */
		uFire: IUniform<number[]>;
		/** How hot its lava is, 0 to 1, and how much of what it burnt is still bare. */
		uFlame: IUniform<number[]>;
		/** The great works near the point looked at: metres east and south of it, and how far around them no tree grows. */
		uWorks: IUniform<number[]>;
		/** The nearest quarry (rock.ts): metres east and south of the point looked at, the way its longer side runs; half its length and breadth, its depth; its stone's region and drought. */
		uPit: IUniform<readonly number[]>;
		uPitSize: IUniform<readonly number[]>;
		uPitStone: IUniform<readonly number[]>;
		/** The nearest dammed lakes: metres east and south of the point looked at, radius and height; and their dams: where, and which way is up the valley. */
		uLakes: IUniform<number[]>;
		uDams: IUniform<number[]>;
		/** The season: see SEASONS. */
		uSeason: IUniform<readonly number[]>;
		/** Realms and cleared land (realms.ts), its strength, and the map's width and height. */
		uRealms: IUniform<Texture | null>;
		uHistory: IUniform<number>;
		uRealm: IUniform<number>;
		uWorld: IUniform<number[]>;
		/** What the year has made of the land (past.ts), the same 40 years before, and the map's width and height in metres. */
		uYear: IUniform<number>;
		uPast: IUniform<Texture | null>;
		uBefore: IUniform<Texture | null>;
		uOnce: IUniform<Texture | null>;
		uBounds: IUniform<number[]>;
		/** The dyes and the pattern of the people who live at the point looked at (customs.ts). */
		uDyes: IUniform<number[]>;
		uMotif: IUniform<number>;
		/** Of the place looked at: whether the nearest seam of coal is dug, its realm has paved its roads, and canals were dug near by (0 or 1); and what share of the pilgrims that a road can hold walk there, or 2 if an army lies before the town. */
		uHere: IUniform<number[]>;
		/** Whether the town nearest to it has walls: 1, or 2 while they go up. */
		uWalled: IUniform<number>;
		/** The way to the sun (sunAt). */
		uSun: IUniform<number[]>;
		/** While the sun's shadows are drawn (sun.ts): where the eye is, and 1; else 0. */
		uCast: IUniform<number[]>;
	};

/** GLSL: how much the ground `p` metres from the point looked at is the yard of a great work, trodden and grazed, 0 to 1. */
export const yardLibrary = /* glsl */ `
uniform vec3 uWorks[4];
float yard(vec2 p) {
	float most = 0.0;
	for (int k = 0; k < 4; k++) if (uWorks[k].z > 40.0) most = max(most, 1.0 - smoothstep(0.86, 0.98, length(p - uWorks[k].xy) / uWorks[k].z));
	return most;
}
`;

/**
 * Places ground for drawing: `place(p, metres)` puts a point `p` metres east and south of the point looked at on screen,
 * leaving in vMpp the metres a device pixel covers there, in vView the way to the eye, in vAway how far off it is and in
 * vHigh its height.
 */
export const placeLibrary = /* glsl */ `
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform float uLift; // vertical exaggeration
uniform float uDist; // metres from the eye to the point looked at
uniform float uMpp;  // metres per device pixel there
uniform vec4 uCast;  // while shadows are drawn: where the eye is, and 1
out float vMpp;
out float vAway;
out float vHigh;
out vec3 vView;
vec4 place(vec2 p, float metres) {
	vec3 at = vec3(p.x, -p.y, metres * uLift);
	vec4 seen = viewMatrix * vec4(at, 1.0);
	bool lit_ = uCast.w > 0.0;
	vec3 view = normalize((lit_ ? uCast.xyz : cameraPosition) - at);
	vView = vec3(view.x, -view.y, view.z);
	vAway = (lit_ ? distance(uCast.xyz, at) : -seen.z) / uDist;
	vHigh = metres;
	vMpp = uMpp * vAway / sqrt(max(view.z, 0.15));
	return projectionMatrix * seen;
}
// The same place pulled 'metres' towards the eye in depth only, so what lies on the ground isn't lost in it.
vec4 lifted(vec4 clip, float metres) {
	float w = clip.w - min(metres, 0.5 * clip.w);
	float z = projectionMatrix[2][2] * -w + projectionMatrix[3][2];
	return vec4(clip.xy, z / w * clip.w, clip.w);
}
`;

/**
 * How far trees are drawn one by one (RENDER-017): 1 close by, 0 where a pixel of `mpp` metres is too coarse for them and
 * the ground shows its painted woods instead. The same at any sharpness (pace.ts), so woods don't change as it adapts.
 */
export const treeLibrary = /* glsl */ `
uniform float uSharp; // share of full resolution drawn at
float treesHere(float mpp) { return 1.0 - smoothstep(0.65, 1.0, mpp * uSharp); }
`;

/** Reads a tile's heights (metres above sea level, BORDER included) at `uv`, bilinearly. */
export const heightLibrary = /* glsl */ `
float heightAt(sampler2D tile, vec2 uv) {
	vec2 p = clamp(uv * 256.0 + ${BORDER - 0.5}, 0.0, ${255 + 2 * BORDER - 0.001});
	ivec2 i = ivec2(p);
	vec2 f = p - vec2(i);
	float a = texelFetch(tile, i, 0).r, b = texelFetch(tile, i + ivec2(1, 0), 0).r;
	float c = texelFetch(tile, i + ivec2(0, 1), 0).r, d = texelFetch(tile, i + ivec2(1, 1), 0).r;
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`;

/**
 * Light (RENDER-022, RENDER-029): the sun in the north-west, 35 degrees up by day (sunAt) and a little warm; the sky, blue from above and
 * warm where it is thrown back by the ground. It adds up in linear light, as real light does, and may grow brighter than a
 * screen can show: shown() rolls that off towards white, so eight bits hold it, and beyond() reads it back.
 */
/** The way to the sun (east, south, up) at `night` 0 to 1: it sinks till dusk, always in the north-west, or the hills painted by day would be lit from the wrong side; then the moon rises there. */
export function sunAt(night: number): [number, number, number] {
	const low = 1 - Math.abs(1 - 2 * night);
	const up = ((35 - 22 * low * low * (3 - 2 * low)) * Math.PI) / 180;
	const level = -Math.cos(up) * Math.SQRT1_2;
	return [level, level, Math.sin(up)];
}

export const lightLibrary = /* glsl */ `
uniform vec3 uSun; // the way to it: east, south, up
#define SUN uSun
// The lower it stands, the more of it falls on what stands up; level ground gets as much, until it is very low.
const vec3 NOON = vec3(-0.5792, -0.5792, 0.5736), NOONLIGHT = 1.2 * vec3(1.06, 1.0, 0.88);
#define SUNLIGHT (min(NOON.z / uSun.z, 2.0) * NOONLIGHT)
vec3 shown(vec3 c) { return min(c, 0.8) + 0.2 * (1.0 - exp(-max(c - 0.8, 0.0) / 0.2)); }
vec3 beyond(vec3 c) { return min(c, 0.8) - 0.2 * log(max(1.0 - max(c - 0.8, 0.0) / 0.2, 0.02)); }

// Light on ground that faces the sun by 'facing' and the zenith by 'up' (cosines) and has this share of the sun and of the
// sky; about 1 on open level ground. What hides the sky is land, and most of that is sunlit.
vec3 daylight(float facing, float up, float sun, float sky) {
	vec3 above = mix(vec3(0.14, 0.15, 0.1), vec3(0.24, 0.325, 0.44), 0.5 + 0.5 * up);
	return sun * max(facing, 0.0) * SUNLIGHT + mix(vec3(0.1, 0.095, 0.075), above, sky);
}

// What share of it stays where something hides the sun (finish.ts).
float unsunned(float facing, float up, float sun, float sky) { return min(daylight(0.0, up, 0.0, sky).g / daylight(facing, up, sun, sky).g, 0.88); }

// The same scene at another hour (RENDER-033): at dusk the light is low and red and the shade blue, at dawn paler; at night the moon stands
// where the sun stood, and by so little light the eye sees hardly any colour, and what it sees is blue.
uniform float uNight; // 0 by day, 0.5 at dusk and dawn, 1 at night
uniform float uDawn;  // 1 at dawn, 0 from day to night
vec3 hour(vec3 c) {
	vec3 l = c * c;
	float grey = dot(l, vec3(0.2, 0.5, 0.3));
	vec3 dusk = l * mix(mix(vec3(0.35, 0.38, 0.68), vec3(0.46, 0.5, 0.72), uDawn), mix(vec3(1.08, 0.75, 0.52), vec3(1.1, 0.88, 0.72), uDawn), smoothstep(0.02, 0.4, grey));
	vec3 night = mix(l, vec3(grey), 0.7) * vec3(0.14, 0.19, 0.3) * (0.55 + 0.9 * grey);
	return sqrt(uNight < 0.5 ? mix(l, dusk, 2.0 * uNight) : mix(dusk, night, 2.0 * uNight - 1.0));
}
vec3 lit(vec3 colour, vec3 light, vec3 shine) { return pow(pow(colour, vec3(2.2)) * light + shine, vec3(1.0 / 2.2)); }

// The air's colour along a way of looking (east, south): warmer towards the sun in the north-west; and the clear sky's.
vec3 haze(vec2 along) {
	float towards = clamp(-0.70710678 * (along.x + along.y), 0.0, 1.0);
	return mix(vec3(0.69, 0.79, 0.89), vec3(0.93, 0.87, 0.78), 0.7 * towards * towards);
}
vec3 skyTowards(vec3 ray) { return mix(haze(ray.xy), vec3(0.36, 0.55, 0.78), 1.0 - exp(-4.5 * max(ray.z, 0.0))); }

// The sun mirrored by a surface facing n, seen from 'eye': 'rough' 0 (a mirror) to 1, 'f0' the share it mirrors head on.
// GGX, as Karis shortened it for phones.
vec3 glint(vec3 n, vec3 eye, float rough, float f0) {
	vec3 h = normalize(SUN + eye);
	float a2 = rough * rough * rough * rough, nh = max(dot(n, h), 0.0), lh = max(dot(SUN, h), 0.3), d = nh * nh * (a2 - 1.0) + 1.0;
	return max(dot(n, SUN), 0.0) * a2 / (d * d * lh * lh * (4.0 * rough + 2.0)) * f0 * SUNLIGHT;
}

// The sky mirrored by it, all the more the flatter the look along it.
vec3 skyGlint(vec3 n, vec3 eye, float rough, float f0) {
	float edge = f0 + max(1.0 - rough - f0, 0.0) * pow(1.0 - min(abs(dot(n, eye)), 1.0), 5.0);
	vec3 sky = skyTowards(reflect(-eye, n));
	return edge * (1.0 - rough) * (1.0 - rough) * sky * sky;
}
`;

/** The air between the eye and the ground, from what place() leaves; needs lightLibrary. */
export const throughAir = /* glsl */ `
vec3 lamps = vec3(0.0); // what gives off light of its own, as it shows at night
// Aerial perspective (RENDER-010, RENDER-018): the far view, and in a tilted one the distance, are seen through more air,
// thickest over low country, so ranges stand out of it. It takes the blue out of the ground's light and adds its own first.
vec3 air(vec3 c, float mppAhead) {
	float veil = 0.12 * smoothstep(30.0, 800.0, mppAhead);
	float thick = 0.08 + 0.12 * exp(-max(vHigh, 0.0) / 900.0) + 0.3 * uDawn * exp(-max(vHigh, 0.0) / 400.0);
	thick *= clamp(uDist / 1200.0, 0.15, 1.0); // a street is clear to its end
	vec3 through = (1.0 - veil) * exp(-thick * max(0.0, vAway - 1.1) * vec3(0.8, 1.0, 1.3));
	c = mix(haze(-vView.xy), c, through);
	if (uNight <= 0.0) return c;
	c = hour(c);
	return shown(sqrt(c * c + lamps * lamps * smoothstep(0.3, 0.8, uNight)));
}
`;

/** Reads fragment inputs left by place(), and that air; needs lightLibrary. */
export const airLibrary = /* glsl */ `
in float vMpp;
in float vAway;
in float vHigh;
in vec3 vView;
uniform float uDist;
// Where a cliff is steeper than the mesh can follow, its lowest triangles reach out over the sea: that is rock, not water.
bool walled(vec4 wet, vec2 rise) { return wet.r > wet.g && vHigh > 2.0 && dot(rise, rise) > 0.25; }
${throughAir}`;
