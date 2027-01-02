import {
	DataTexture,
	FloatType,
	LinearFilter,
	LinearMipmapLinearFilter,
	RedFormat,
	RGBAFormat,
	UnsignedByteType,
	WebGLRenderTarget,
	type PixelFormat,
	type TextureDataType
} from 'three';
import { BORDER } from '#lib/data/tiles.ts';
import { material } from './easel.ts';
import { ROW } from './grass.ts';
import { lavaLibrary } from './lava.ts';
import { mistLibrary } from './mist.ts';
import type { Prepared } from './prepare.ts';
import { cellLibrary } from './cellular.ts';
import { pastLibrary } from './past.ts';
import { quarryLibrary, rockLibrary, stoneLibrary } from './rock.ts';
import { strewnLibrary } from './scans.ts';
import { seaFragment } from './sea.ts';
import {
	airLibrary,
	heightLibrary,
	placeLibrary,
	treeLibrary,
	yardLibrary,
	type Shared
} from './space.ts';
import { library, onWater } from './water.ts';

/** Width of a tile's painted texture, pixels: two to a height sample. */
const PAINT = 512;

/** What a tile's mesh draws: part of a tile, morphing from an older coarser one while it is new. */
const patchVertex = /* glsl */ `
precision highp float;
precision highp int;
in vec3 aGrid; // across and down the patch, 0 to 1; 1 on the skirt that hides cracks between tiles
uniform sampler2D uElev;
uniform sampler2D uElevOld;
uniform vec4 uPatch;  // east, south (metres from the point looked at) and width of the patch; the tile's pixel, metres
uniform vec3 uRect;   // the patch in its tile: corner and width, 0 to 1
uniform vec3 uRectOld; // the tile in the older tile
uniform float uFade;  // 0 all older tile .. 1 all this one
uniform float uFoot;  // where the map ends, down the tile
out vec2 vUV;
out vec2 vRise; // of the ground, east and south
out float vLow; // 0 to 1, how much mist gathers here (mist.ts)
uniform sampler2D uNear;
${heightLibrary}
${placeLibrary}
void main() {
	vUV = uRect.xy + aGrid.xy * uRect.z;
	float down = min(vUV.y, uFoot);
	vec2 p = uPatch.xy + vec2(aGrid.x, (down - uRect.y) / uRect.z) * uPatch.z;
	vUV.y = down;
	float h = heightAt(uElev, vUV);
	if (uFade < 1.0) h = mix(heightAt(uElevOld, uRectOld.xy + vUV * uRectOld.z), h, uFade);
	vec2 d = vec2(max(uRect.z / 32.0, 1.0 / 256.0), 0.0);
	vRise = vec2(heightAt(uElev, vUV + d) - heightAt(uElev, vUV - d), heightAt(uElev, vUV + d.yx) - heightAt(uElev, vUV - d.yx)) / (512.0 * d.x * uPatch.w);
	// Mist lies on the floors of valleys and on level ground. Worked out here it thins gently where the engine knows of no brook.
	float rise = length(vRise), floor_ = 0.0;
	for (int k = 0; k < 5; k++) {
		vec2 at = vUV + 1.5 * d.x * vec2(k == 1 ? 1 : k == 2 ? -1 : 0, k == 3 ? 1 : k == 4 ? -1 : 0);
		floor_ += 0.2 * smoothstep(210.0, 20.0, textureLod(uNear, at, 0.0).r * 255.0);
	}
	vLow = max(floor_, smoothstep(0.1, 0.03, rise)) * smoothstep(0.6, 0.2, rise);
	gl_Position = place(p, h - aGrid.z * (6.0 * uPatch.w + 2.0));
#ifdef SEA
	gl_Position = lifted(gl_Position, uPatch.w * uLift); // over the bed, also where tiles meet
#endif
}
`;

const landFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
in vec2 vRise;
in float vLow;
out vec4 outColour;
uniform sampler2D uPaint;
uniform sampler2D uPaintOld;
uniform sampler2D uMatter;
uniform sampler2D uSward; // on coarser tiles, seen from afar, whose land it is (realms.ts): a phone reads no more than 16 textures at once
uniform sampler2D uWet;
uniform sampler2D uUsed;
uniform vec3 uRectOld;
uniform float uFade;
uniform float uMpp;
uniform mat4 viewMatrix;
uniform float uClose; // 1 on the finest tiles, which carry what the ground is made of
uniform vec2 uWave;
uniform vec4 uPatch;
uniform vec3 uRect;
uniform vec4 uTile; // the tile: its corner and width, map units; metres in one
uniform float uHistory;
uniform float uRealm; // whether whose land it is shows
uniform vec2 uWorld;
${library}
${cellLibrary()}
${airLibrary}
${lavaLibrary}
${mistLibrary}
${pastLibrary}
${treeLibrary}
${rockLibrary}
${stoneLibrary}
${quarryLibrary}
${strewnLibrary}

// What lies on the ground, from photos from the air, each at its own size (D-104): the nearer ones show from close by, and all fade into
// the ground's own colour as they get too small to see. k: loose stones or sand, turf, snow. worn: turf trodden to bare earth. rough: 0 level pasture, 1 crags or woods.
vec3 cover(vec3 c, vec3 k, float worn, float rough, vec2 w, inout vec3 tilt) {
	vec4 sward = uClose > 0.0 ? texture(uSward, vUV) : vec4(0.0);
	float sown = smoothstep(0.35, 0.9, sward.a) * smoothstep(0.02, 0.1, max(k.y, k.x));
	float far = noiseAt(w, 128.0), near = mpp < 2.0 ? noiseAt(w, 32.0) : 0.0, close = smoothstep(2.0, 0.8, mpp);
	float cobbled = uClose * smoothstep(0.87, 0.97, min(sward.r, sward.g)); // for rows, the lesser is 0.86 at most
	k.y *= (1.0 - 0.75 * sown) * (1.0 - worn) * (1.0 - cobbled);
	vec3 tone = vec3(1.0);
	vec2 lean = vec2(0.0);
	// Stones lie about where the grass is poor; where it is lush, the meadow's own picture seen four times as large tells its patches.
	float lush = smoothstep(0.0, 0.05, c.g - c.r);
	strew(w, PASTURE, far, k.y * (1.0 - rough) * (1.0 - lush), tone, lean);
	strew(0.25 * w, MEADOW, far, k.y * (1.0 - rough) * lush, tone, lean);
	strew(w, CRAG, far, k.y * rough, tone, lean);
	strew(w, MEADOW, near, k.y * close, tone, lean);
	tone = mix(vec3(dot(tone, vec3(0.3, 0.6, 0.1))), tone, smoothstep(-0.04, 0.04, c.g - c.r)); // what shows between the blades would be violet on brown earth
	float sandy = smoothstep(0.08, 0.16, c.r - c.b);
	strew(w, BOULDERS, far, k.x * (1.0 - sandy), tone, lean);
	strew(w, GRIT, near, k.x * close * (1.0 - 0.6 * sandy), tone, lean);
	strew(w, SHORE, near, k.x * close * sandy, tone, lean);
	strew(w, EARTH, near, max(worn, 0.7 * sown) * close, tone, lean);
	// Single cobbles are gone where a pixel is as wide as one: nothing but the repeating of their photo would show.
	strew(w, COBBLES, near, cobbled * smoothstep(0.24, 0.08, mpp), tone, lean);
	if (cobbled > 0.02) tone *= mix(vec3(1.0), vec3(1.0) + vec3(0.5, 0.42, 0.3) * noiseAt(w, 32.0) + vec3(0.34, 0.3, 0.24) * noiseAt(w, 8.0), cobbled); // swept and trodden, or damp and dirty
	// Before the eye those photos have no more to show: the same again, five times smaller.
	strew(5.0 * w, k.y > max(k.x, max(worn, 0.5 * sown)) ? MEADOW : EARTH, near, 0.7 * smoothstep(0.12, 0.03, mpp) * (1.0 - cobbled) * max(max(k.x, k.y), max(worn, 0.7 * sown)), tone, lean);
	strew(w, DRIFT, far, 0.35 * k.z, tone, lean);
	if (k.y > 0.02 && mpp < 0.2) {
		// Flowers in the green.
		float green = smoothstep(0.02, 0.09, c.g - c.r);
		vec2 i = floor(w / 0.8), h = hash22(i);
		float bloom = green * k.y * step(sward.a, 0.1) * step(0.55, h.x) * smoothstep(0.1, 0.35, noiseAt(w, 16.0)) * resolved(0.4);
		float petal = smoothstep(0.1, 0.05, length(w / 0.8 - i - 0.5 - 0.35 * h.yx));
		c = mix(c, h.y > 0.3 ? vec3(0.92, 0.88, 0.7) : h.y > -0.3 ? vec3(0.9, 0.75, 0.22) : vec3(0.62, 0.45, 0.75), bloom * petal);
	}
	if (sown > 0.02) {
		// The plough's furrows, and what stands on their ridges.
		vec2 across = normalize(2.0 * sward.rg - 1.0 + 1e-4);
		float x = dot(w, across) + 0.14 * noiseAt(w, 4.0) + 0.06 * close * noiseAt(w, 1.0), row = 6.2832 * x / ${ROW};
		lean += sown * across * (0.22 * resolved(${ROW}) * cos(row) + 0.06 * resolved(7.0) * cos(0.8976 * x));
		tone *= 1.0 + sown * 0.12 * resolved(${ROW}) * sin(row);
	}
	tilt.xy += lean;
	return c * max(tone, 0.2);
}

${yardLibrary}
vec2 onLand; // where in the tile the ground's colours are taken from: vUV, or up the cliff from there (walled)

// Bare rock, drawn on the face itself: on level ground over east and south, on walls over height and east or south. In a
// tilted view the paint, made from above, is stretched down the walls, so only its broad colours are taken there: the lightest and
// the darkest round about, snow and stone or turf and stone, and the rock's own relief says which of them lies where, with a sharp edge.
vec3 rock(vec3 c, float firm, inout float bare, vec2 w, inout vec3 tilt) {
	float steep = length(vRise), wall = firm * smoothstep(0.65, 0.9, steep);
	float leaning = smoothstep(0.98, 0.75, viewMatrix[2][2]) * smoothstep(0.4, 0.7, steep) * smoothstep(90.0, 60.0, mpp); // the camera
	bool tilted = leaning > 0.0;
	vec3 light = c, dark = c;
	float share = 0.5;
	if (tilted) {
		wall = max(wall, firm * leaning);
		vec3 broad = vec3(0.0);
		for (int k = 0; k < 3; k++) {
			vec3 near = textureLod(uPaint, onLand + ${(12 / PAINT).toFixed(4)} * (k == 0 ? vec2(0.0, 1.0) : vec2(k == 1 ? 0.87 : -0.87, -0.5)), 2.0).rgb;
			if (near.b > near.r + 0.12) near = c; // the sea at its foot
			broad += near / 3.0;
			if (k == 0 || near.g > light.g) light = near;
			if (k == 0 || near.g < dark.g) dark = near;
		}
		share = (broad.g - dark.g) / max(light.g - dark.g, 0.02);
		float stony = 1.0 - smoothstep(0.0, 0.06, broad.g - max(broad.r, broad.b)); // not wood or turf
		leaning *= 0.9 * firm * stony;
		c = mix(c, broad, leaning);
		bare = max(bare, wall * stony * (1.0 - smoothstep(0.6, 0.8, c.b)));
	}
	if (bare < 0.02) return c;
	float east = smoothstep(0.44, 0.56, vRise.x * vRise.x / dot(vRise, vRise));
	// Metres a pixel covers on the face, by how squarely it meets the eye.
	float squarely = dot(normalize(vec3(-vRise, 1.0)), normalize(vView));
	float pixel = uMpp * vAway / sqrt(max(squarely, 0.15));
	vec3 lean = vec3(0.0);
	float tone = 0.0;
	if (wall < 1.0) { vec3 f = (1.0 - wall) * facets(w, pixel); lean.xy += f.xy; tone += f.z; }
	if (wall * east > 0.0) { vec3 f = wall * east * facets(vec2(w.y, 0.7 * vHigh), pixel); lean.yz += f.xy; tone += f.z; }
	if (wall * east < wall) { vec3 f = wall * (1.0 - east) * facets(vec2(w.x, 0.7 * vHigh), pixel); lean.xz += f.xy; tone += f.z; }
	if (tilted) c = mix(c, mix(dark, light, smoothstep(-0.12, 0.12, share - 0.5 - 1.6 * tone + 0.8 * lean.z)), leaning);
	tilt += 3.2 * bare * lean;
	return c * (1.0 + 1.4 * bare * tone);
}

// Lit windows, at most one in each cell of a grid.
float windowsAt(vec2 p) {
	vec4 q = cells(p);
	return step(0.4, fract(7.3 * q.w)) * smoothstep(0.4, 0.05, length(q.yz)) * (0.4 + fract(11.7 * q.w));
}

void main() {
	mpp = vMpp;
	vec4 wet = texture(uWet, vUV);
	onLand = vUV;
	if (walled(wet, vRise)) for (int k = 1; k < 5 && wet.r > 0.1; k++) wet = texture(uWet, onLand = vUV + float(k) / 128.0 * normalize(vRise));
	vec4 paint = texture(uPaint, onLand);
	vec3 c = paint.rgb;
	if (wet.r + wet.g > 0.75) { // under water, which hides it; opaque, for a tree may hang over it
		outColour = vec4(0.0, 0.0, 0.0, 0.6);
		return;
	}
	// Beyond the drawn trees, the coarser tile's painted woods.
	float mine = uFade * mix(1.0, treesHere(mpp), uClose);
	if (mine < 1.0) c = mix(texture(uPaintOld, uRectOld.xy + onLand * uRectOld.z).rgb, c, mine);
	c = beyond(c);
	vec2 w = uWave + vUV * 256.0 * uPatch.w;
	// What it is made of. Coarser tiles don't say, but nothing else is as bright as snow in the sun.
	vec4 matter = uClose > 0.0 ? texture(uMatter, onLand) : vec4(0.0);
	float pool = min(matter.r, matter.g); // rice fields under water (ground.ts)
	matter.rg -= pool;
	float bare = 0.0, sun = 1.0, damp = 0.0, snow = smoothstep(0.7, 0.85, c.b);
	vec3 tilt = vec3(0.0);
	if (uClose > 0.0) {
		sun = matter.b;
		snow = matter.a;
		// Scree is broken rock, and grey, which sand and soil are not.
		bare = max(matter.r, 0.8 * matter.g * (1.0 - smoothstep(0.05, 0.15, c.r - c.b))) * (1.0 - smoothstep(0.7, 1.6, mpp));
		damp = max(pool, matter.g * smoothstep(0.9, 0.3, vHigh)); // sand the waves have just left
	}
	vec2 p = uPatch.xy + (vUV - uRect.xy) * 256.0 * uPatch.w, fire = p - uFire.xy;
	float worn = 0.0, yards = mpp < 14.0 ? yard(p + 9.0 * vec2(noiseAt(w, 32.0), noiseAt(w + 71.0, 32.0))) : 0.0;
	if (yards > 0.0) {
		// No one ploughs around a great work: grass, worn away where most people walk.
		pool *= 1.0 - yards;
		damp *= 1.0 - yards;
		matter.r *= 1.0 - yards;
		worn = 0.9 * yards * smoothstep(0.1, 0.45, noiseAt(w, 32.0) + 0.5 * noiseAt(w, 8.0));
		c = mix(c, mix(mix(vec3(0.42, 0.45, 0.25), vec3(0.5, 0.48, 0.31), 0.5 + noiseAt(w, 64.0)), vec3(0.58, 0.51, 0.39), worn), 0.92 * yards * (1.0 - snow));
	}
	bool hidden = nearFire(fire) && uFlame.y > 0.9 && dot(fire, fire) < 20000.0; // under the lake of lava
	if (hidden) bare = snow = damp = 0.0;
	else c = rock(c, paint.a, bare, w, tilt);
	float near = hidden ? 0.0 : smoothstep(16.0, 6.0, mpp);
	if (near > 0.0) {
		float loose = uClose * matter.g, wood = smoothstep(0.02, 0.08, c.g - c.r) * smoothstep(0.5, 0.35, c.g);
		near *= smoothstep(0.0, 0.55, dot(normalize(vec3(-vRise, 1.0)), normalize(vView))); // seen along the ground, a photo from above is all streaks
		c = cover(c, near * vec3(loose, max(0.0, 1.0 - snow - pool - max(bare, loose)), snow * (1.0 - bare)), worn, max(wood, smoothstep(0.2, 0.45, length(vRise))), w, tilt);
	}

	// The paint is lit as the tile's slopes lie. Here the light changes by how the grain tilts them, and shines off (RENDER-029).
	float gloss = max(max(snow, damp), 0.6 * bare);
	if (gloss + near > 0.01) {
		vec3 even = normalize(vec3(-vRise, 1.0)), n = normalize(even + tilt);
		sun *= smoothstep(0.0, 0.25, dot(even, SUN)); // a slope turned away keeps its grain in the shade
		vec3 change = daylight(dot(n, SUN), n.z, sun, 1.0) / daylight(dot(even, SUN), even.z, sun, 1.0);
		vec3 shine = vec3(0.0);
		if (gloss > 0.01) {
			vec3 eye = normalize(vView);
			float rough = mix(mix(0.6, 0.45, snow), 0.15, damp);
			shine = gloss * (sun * glint(n, eye, rough, 0.04) + skyGlint(n, eye, rough, 0.04));
		}
		c = sqrt(c * c * min(change, 2.5) + shine); // lit(), near enough, for a tenth of the work
	}
	if (uPitSize.z > 0.0 && mpp < 8.0 && length(p - uPit.xy) < uPitSize.x + uPitSize.y + 20.0) {
		vec4 past = texture(uPast, (uTile.xy + vUV * uTile.z) / uWorld);
		float grown = past.a * smoothstep(2.7, 3.4, 5.0 * past.g);
		if (grown > 0.02) c = quarry(c, p, vRise, grown);
	}
	if (nearFire(fire)) c = burnt(c, fire, vRise);
	if (uNight > 0.0) {
		if (nearFire(fire)) lamps = c * (1.3 * smoothstep(0.25, 0.65, c.r - c.b) + 0.7 * uFlame.x * vec3(1.0, 0.3, 0.06) * exp(-length(fire) / 700.0));
		// Light from the houses of towns: windows where they are too small to be drawn, and what falls on the ground.
		vec4 past = texture(uPast, (uTile.xy + vUV * uTile.z) / uWorld);
		float rank = 255.0 * texelFetch(uUsed, ivec2(min(vUV, 0.999) * 256.0), 0).a;
		float built = smoothstep(0.72, 1.0, useNow(texture(uUsed, vUV).r, rank, grown(rank, past)));
		if (built > 0.0) {
			float k = max(0.0, log2(mpp / 2.5));
			float windows = mix(windowsAt(w / (9.0 * exp2(floor(k)))), windowsAt(w / (18.0 * exp2(floor(k)))), fract(k));
			lamps += built * vec3(1.0, 0.6, 0.25) * (0.13 + 0.3 * noiseAt(w, 32.0) + 1.8 * windows * smoothstep(1.5, 3.0, mpp));
		}
	}
	// Whose land it is, on the wide map: a wash that keeps the ground's own light and shade.
	float told = uHistory * uRealm * smoothstep(50.0, 600.0, uMpp);
	if (told > 0.0) {
		vec4 realm = texture(uSward, (uTile.xy + vUV * uTile.z) / uWorld) * told;
		c = c * (1.0 - realm.a) + realm.rgb * (0.45 + 1.1 * dot(c, vec3(0.3, 0.5, 0.2)));
	}
	vec3 lie = normalize(vec3(-vRise, 1.0));
	// It is painted as it lies in the light of day: another sun finds other slopes.
	if (uNight > 0.0) c *= sqrt(clamp(daylight(dot(lie, SUN), lie.z, sun, 1.0) / (daylight(0.0, lie.z, 0.0, 1.0) + sun * max(dot(lie, NOON), 0.0) * NOONLIGHT), 0.0, 2.0));
	c = misty(c, vUV, w, vLow, wet.a) * clouds(w);
	outColour = vec4(air(shown(c), uMpp), unsunned(dot(lie, SUN), lie.z, sun, 1.0));
}
`;

/** Uniforms of one patch, set by TileLayer for each draw; land and sea share them. */
export const patchUniforms = (shared: Shared) => ({
	...shared,
	uElev: { value: null as DataTexture | null },
	uElevOld: { value: null as DataTexture | null },
	uWet: { value: null as DataTexture | null },
	uNear: { value: null as DataTexture | null },
	uUsed: { value: null as DataTexture | null },
	uPaint: { value: null as unknown },
	uPaintOld: { value: null as unknown },
	uMatter: { value: null as unknown },
	uSward: { value: null as unknown },
	uPatch: { value: [0, 0, 0, 0] },
	uRect: { value: [0, 0, 1] },
	uRectOld: { value: [0, 0, 1] },
	uFade: { value: 1 },
	uFoot: { value: 1 },
	uClose: { value: 0 },
	uThin: { value: 1 },
	uWave: { value: [0, 0] },
	uTile: { value: [0, 0, 1, 1] },
	uLine: { value: [0, 0] }
});

/** The land's and the sea's materials for one patch. */
export const patchMaterials = (uniforms: ReturnType<typeof patchUniforms>) =>
	[
		material(patchVertex, landFragment, uniforms, { side: 2 }),
		material(patchVertex, seaFragment, uniforms, {
			defines: { SEA: '' },
			transparent: true,
			...onWater
		})
	] as const;

/** A tile's fields as textures, and the picture painted from them. */
export interface TileTextures {
	elev: DataTexture;
	wet: DataTexture;
	near: DataTexture;
	used: DataTexture;
	/** Colour, and on the finest tiles what the ground is made of (rock, stones, snow) with its share of the sun, and what grows on it (ground.ts). */
	paint: WebGLRenderTarget;
	towns: Prepared['towns'];
}

function data(
	pixels: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>,
	size: number,
	format: PixelFormat,
	type: TextureDataType
): DataTexture {
	const texture = new DataTexture(pixels, size, size, format, type);
	if (type !== FloatType) texture.magFilter = texture.minFilter = LinearFilter;
	texture.needsUpdate = true;
	return texture;
}

/** A tile's textures; its picture is still to be painted. */
export function tileTextures(tile: Prepared, size: number): TileTextures {
	const paint = new WebGLRenderTarget(PAINT, PAINT, {
		count: tile.life ? 3 : 1, // on the finest
		depthBuffer: false,
		generateMipmaps: true,
		minFilter: LinearMipmapLinearFilter,
		anisotropy: 4
	});
	for (const more of paint.textures.slice(1)) more.anisotropy = 1; // only colours need it
	return {
		elev: data(tile.elevation, size + 2 * BORDER, RedFormat, FloatType),
		wet: data(tile.wet, size, RGBAFormat, UnsignedByteType),
		near: data(tile.near, size, RGBAFormat, UnsignedByteType),
		used: data(tile.used, size, RGBAFormat, UnsignedByteType),
		paint,
		towns: tile.towns
	};
}
