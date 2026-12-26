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
import type { Prepared } from './prepare.ts';
import { cellLibrary, rockLibrary } from './rock.ts';
import { seaFragment } from './sea.ts';
import { airLibrary, heightLibrary, placeLibrary, treeLibrary, type Shared } from './space.ts';
import { library } from './water.ts';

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
out vec4 outColour;
uniform sampler2D uPaint;
uniform sampler2D uPaintOld;
uniform sampler2D uMatter;
uniform sampler2D uWet;
uniform vec3 uRectOld;
uniform float uFade;
uniform float uMpp;
uniform float uClose; // 1 on the finest tiles, which carry what the ground is made of
uniform vec2 uWave;
uniform vec4 uPatch;
${library}
${cellLibrary()}
${airLibrary}
${treeLibrary}
${rockLibrary}

// The ground's grain from about a metre a pixel inwards (RENDER-015), as a slope to light and a tone.
vec3 closeUp(vec3 c, vec4 k, vec2 w) {
	vec2 bump = vec2(0.0);
	float tone = 1.0;
	if (k.g > 0.02) {
		// Stones and shingle of a few sizes, scattered over grit and sand.
		for (float s = 0.9; s > 0.08; s *= 0.45) {
			float seen = resolved(s) * k.g;
			if (seen <= 0.0) break;
			vec4 q = cells(w / s);
			float r = 0.16 + 0.24 * fract(q.w * 9.7);
			float stone = step(0.1, q.w) * (1.0 - smoothstep(0.75 * r, r, length(q.yz)));
			bump += seen * stone * 1.6 * q.yz / r * 0.5;
			tone *= 1.0 + seen * stone * 0.3 * (q.w - 0.4);
		}
		tone *= 1.0 + k.g * 0.3 * (seenNoise(w, 0.25) + seenNoise(w, 1.0));
	}
	if (k.b > 0.02) {
		// Turf: tussocks, then blades combed by the wind, bare earth between them, flowers in the green.
		for (float s = 4.0; s > 0.2; s *= 0.5) bump += k.b * 0.9 * vec2(seenNoise(w, s), seenNoise(w + 47.0, s));
		float lean = 0.8 * noiseAt(w, 8.0);
		vec2 along = vec2(cos(lean + 0.4), sin(lean + 0.4));
		vec2 blade = vec2(dot(w, along) * 0.22, dot(w, vec2(-along.y, along.x)));
		tone *= 1.0 + k.b * (0.7 * seenNoise(blade, 0.25) + 0.7 * seenNoise(blade + 9.0, 0.125) + 0.35 * seenNoise(w, 1.0));
		float green = smoothstep(0.02, 0.09, c.g - c.r);
		c = mix(c, c * vec3(1.18, 1.12, 0.85), k.b * 0.6 * smoothstep(0.05, 0.4, noiseAt(w + 5.0, 2.0)) * resolved(2.0));
		vec4 q = cells(w / 0.7);
		float size = 0.3 + 0.35 * fract(q.w * 7.3);
		float tuft = step(-0.35, q.w) * (1.0 - smoothstep(0.3 * size, size, length(q.yz))) * resolved(0.7) * k.b;
		bump += 0.9 * tuft * q.yz;
		tone *= 1.0 + tuft * (0.18 + 0.2 * q.w) - 0.06 * resolved(0.7) * k.b;
		vec2 i = floor(w / 0.8);
		vec2 h = hash22(i);
		float bloom = green * k.b * step(0.55, h.x) * smoothstep(0.1, 0.35, noiseAt(w, 16.0)) * resolved(0.4);
		float petal = smoothstep(0.1, 0.05, length(w / 0.8 - i - 0.5 - 0.35 * h.yx));
		c = mix(c, h.y > 0.3 ? vec3(0.92, 0.88, 0.7) : h.y > -0.3 ? vec3(0.9, 0.75, 0.22) : vec3(0.62, 0.45, 0.75), bloom * petal);
	}
	if (k.a > 0.02) {
		// Snow: wind-packed ripples and drifts.
		vec2 across = vec2(dot(w, vec2(0.92, 0.39)), 0.3 * dot(w, vec2(-0.39, 0.92)));
		for (float s = 8.0; s > 0.3; s *= 0.5) bump += k.a * 0.22 * vec2(0.92, 0.39) * seenNoise(across, s);
	}
	return c * tone * (1.0 + 0.62 * dot(bump, SUN.xy));
}

// Bare rock, drawn on the face itself: on level ground over east and south, on walls over height and east or south. In a
// tilted view the paint, made from above, is stretched down the walls, so only its broad colour is taken there.
vec3 rock(vec3 c, float firm, float bare, vec2 w) {
	float wall = firm * smoothstep(0.65, 0.9, length(vRise));
	if (vView.z < 0.96 * length(vView) && mpp < 90.0 && wall > 0.0) {
		c = mix(c, textureLod(uPaint, vUV, 3.5).rgb, 0.9 * wall);
		bare = max(bare, wall * (1.0 - smoothstep(0.0, 0.06, c.g - max(c.r, c.b))) * (1.0 - smoothstep(0.6, 0.8, c.b)));
	}
	if (bare < 0.02) return c;
	float east = smoothstep(0.4, 0.6, vRise.x * vRise.x / dot(vRise, vRise));
	// Metres a pixel covers on the face, by how squarely it meets the eye.
	float squarely = dot(normalize(vec3(-vRise, 1.0)), normalize(vView));
	float pixel = uMpp * vAway / sqrt(max(squarely, 0.15));
	float light = 0.0;
	if (wall < 1.0) light += (1.0 - wall) * facets(w, pixel);
	if (wall * east > 0.0) light += wall * east * facets(vec2(w.y, 0.7 * vHigh), pixel);
	if (wall * east < wall) light += wall * (1.0 - east) * facets(vec2(w.x, 0.7 * vHigh), pixel);
	return c * (1.0 + 1.2 * bare * light);
}

void main() {
	mpp = vMpp;
	vec4 paint = texture(uPaint, vUV);
	vec3 c = paint.rgb;
	vec4 wet = texture(uWet, vUV);
	if (wet.r + wet.g > 0.75) { // under water, which hides it
		outColour = vec4(0.0);
		return;
	}
	// Beyond the drawn trees, the coarser tile's painted woods.
	float mine = uFade * mix(1.0, treesHere(mpp), uClose);
	if (mine < 1.0) c = mix(texture(uPaintOld, uRectOld.xy + vUV * uRectOld.z).rgb, c, mine);
	vec2 w = uWave + vUV * 256.0 * uPatch.w;
	vec4 matter = uClose * texture(uMatter, vUV);
	c = rock(c, paint.a, matter.r * (1.0 - smoothstep(0.7, 1.6, mpp)), w);
	float close = uClose * (1.0 - smoothstep(0.35, 0.9, mpp));
	if (close > 0.0) c = closeUp(c, close * matter, w);
	c *= clouds(w);
	outColour = vec4(air(c, uMpp), 1.0);
}
`;

/** Uniforms of one patch, set by TileLayer for each draw; land and sea share them. */
export const patchUniforms = (shared: Shared) => ({
	...shared,
	uElev: { value: null as DataTexture | null },
	uElevOld: { value: null as DataTexture | null },
	uWet: { value: null as DataTexture | null },
	uPaint: { value: null as unknown },
	uPaintOld: { value: null as unknown },
	uMatter: { value: null as unknown },
	uPatch: { value: [0, 0, 0, 0] },
	uRect: { value: [0, 0, 1] },
	uRectOld: { value: [0, 0, 1] },
	uFade: { value: 1 },
	uFoot: { value: 1 },
	uClose: { value: 0 },
	uWave: { value: [0, 0] }
});

/** The land's and the sea's materials for one patch. */
export const patchMaterials = (uniforms: ReturnType<typeof patchUniforms>) =>
	[
		material(patchVertex, landFragment, uniforms, { side: 2 }),
		material(patchVertex, seaFragment, uniforms, {
			defines: { SEA: '' },
			transparent: true,
			premultipliedAlpha: true,
			blending: 1
		})
	] as const;

/** A tile's fields as textures, and the picture painted from them. */
export interface TileTextures {
	elev: DataTexture;
	wet: DataTexture;
	/** Only for painting: dropped from the graphics card once that is done. */
	near: DataTexture;
	/** Colour, and on the finest tiles what the ground is made of (rock, stones, turf, snow). */
	paint: WebGLRenderTarget;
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
		count: tile.trees ? 2 : 1,
		depthBuffer: false,
		generateMipmaps: true,
		minFilter: LinearMipmapLinearFilter,
		anisotropy: 4
	});
	return {
		elev: data(tile.elevation, size + 2 * BORDER, RedFormat, FloatType),
		wet: data(tile.wet, size, RGBAFormat, UnsignedByteType),
		near: data(tile.near, size, RGBAFormat, UnsignedByteType),
		paint
	};
}
