import {
	CustomBlending,
	DoubleSide,
	Group,
	InstancedBufferGeometry,
	InstancedInterleavedBuffer,
	LinearMipmapLinearFilter,
	RepeatWrapping,
	WebGLRenderTarget,
	InterleavedBufferAttribute,
	Float32BufferAttribute,
	GLSL3,
	Mesh,
	OneFactor,
	RawShaderMaterial,
	ZeroFactor
} from 'three';
import { picture, type Easel } from './easel.ts';
import { cellLibrary } from './cellular.ts';
import { library } from './water.ts';
import { seasonLibrary } from './seasons.ts';
import { pastLibrary } from './past.ts';
import { TREE_STRIDE } from './vegetation.ts';
import { lavaMapLibrary } from './lava.ts';
import { airLibrary, lightLibrary, placeLibrary, treeLibrary, type Shared } from './space.ts';
import { CASTS } from './sun.ts';

/*
 * Trees (D-022, D-035, D-050): one instance a tree. Its crown is a round, lumpy volume by its shape, wrapped from above and
 * from the sides in one texture of foliage: boughs of twigs of leaves, bumpy to the light and ragged at the outline, all of
 * which averages out by itself with distance. Palms are a picture of fronds, drawn from above over a drooping disc. The
 * sun sees them too, for their shadows (sun.ts).
 */

/** Metres the texture of foliage spans. */
const FOLIAGE = 10;

/** Foliage that repeats: leaves in twigs in boughs. Its slope across and down, its height, and each bough's own number. */
const foliageFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
out vec4 outColour;
float wrap;
${library}
${cellLibrary('mod(i + o, wrap)')}
float number;
float height(vec2 uv) {
	float sum = 0.0;
	for (int k = 0; k < 3; k++) {
		wrap = k == 0 ? 7.0 : k == 1 ? 19.0 : 48.0;
		vec4 q = cells(uv * wrap);
		if (k == 0) number = 0.5 + 0.5 * q.w;
		sum += (k == 0 ? 0.42 : k == 1 ? 0.28 : 0.15) * max(1.0 - 2.2 * dot(q.yz, q.yz), 0.0);
	}
	// Leaves, each a flat blade that lies its own way.
	wrap = 110.0;
	vec4 q = cells(uv * wrap);
	float a = 40.0 * q.w;
	return sum + 0.15 * clamp(0.5 + 0.9 * dot(q.yz, vec2(cos(a), sin(a))), 0.0, 1.0) * smoothstep(0.0, 0.12, q.x);
}
void main() {
	const float E = 1.0 / 1024.0;
	float h = height(vUV);
	vec2 slope = vec2(height(vUV + vec2(E, 0.0)), height(vUV + vec2(0.0, E))) - h;
	outColour = vec4(0.5 + 18.0 * slope, h, number);
}
`;

/** The texture of foliage, drawn once. */
export function foliageTexture(easel: Easel): WebGLRenderTarget {
	const target = new WebGLRenderTarget(1024, 1024, {
		depthBuffer: false,
		generateMipmaps: true,
		minFilter: LinearMipmapLinearFilter,
		wrapS: RepeatWrapping,
		wrapT: RepeatWrapping
	});
	const material = picture(foliageFragment);
	easel.paint(material, target);
	material.dispose();
	return target;
}

const common = /* glsl */ `
precision highp float;
precision highp int;
in float vMpp;
in float vAway;
in float vHigh;
in vec3 vView;

flat in float vShape;
flat in float vSeed;
flat in float vRadius;
flat in float vHeight;

float hash12(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}

// The tree's own random numbers.
float rnd(float k) {
	return hash12(vec2(vSeed * 4099.0, k * 1.618));
}

const float TAU = 6.2831853;

// A tree fades in as its crown grows from about 1 to 2.4 screen pixels across (ZOOM-019), the biggest first.
#define GROW smoothstep(0.5, 1.2, vRadius / vMpp)
`;

/** The crown's depth as a share of the tree's height: all of a cypress, a spreading disc on an acacia. */
const depthLibrary = /* glsl */ `
float crownDepth(int shape, float radius, float height) {
	if (shape == 0) return 0.9;
	if (shape == 5) return 0.95;
	if (shape == 6) return clamp(0.7 * radius / height, 0.12, 0.3);
	if (shape == 8 || shape == 10) return 1.0;
	return clamp((shape == 1 ? 1.7 : 2.4) * radius / height, 0.68, 0.88);
}
`;

const vertexHead = /* glsl */ `
precision highp float;
precision highp int;
in vec3 aPosition; // the way out from the trunk, and how far down the crown, 0 to 1; on the trunk 2 at its foot, 3 on top
in vec3 aBough;    // on a bough: its corner across and up, -1 to 1, and its half width in crown radii, else 0
in vec4 aTree;     // x, y (metres from the tile's corner), crown radius, height (m)
in vec4 aLook;     // shape, form seed, lean x, y (m)
in vec4 aColour;   // sunlit foliage rgb, bloom
in float aGround;  // height of the ground, m
in vec3 aYear;     // the year's mean temperature, C, how far winter falls below it, and 1 if the tree sheds its leaves, or 2 and its stand's place in the round if it is coppiced
in vec3 aSince;    // the rank of the place whose land it is on, how far that must have grown to clear it, and the share of the woods left below which it is felled; -2 there for a tree in an orchard or a hedge, which comes with the place
uniform float uTime;
uniform vec2 uCorner; // the tile's corner, metres from the point looked at
uniform vec2 uOrigin; // the same as shares of the map
uniform vec2 uBounds; // width and height of the map, metres
uniform sampler2D uBefore; // uPast 40 years ago
uniform float uGrown; // 0 to 1 as a new tile's trees spring up
uniform vec3 uWorks[4]; // great works: metres from the point looked at, and how far around them is clear
uniform vec4 uLakes[2], uDams[2]; // see space.ts
${placeLibrary}
${treeLibrary}
${depthLibrary}
${lavaMapLibrary}
${pastLibrary}
flat out float vShape;
flat out float vSeed;
flat out float vRadius;
flat out float vHeight;

// Whether it stands this year: 1 grown, 0.5 young, 0 not at all, -1 a stump.
bool there(vec4 past) {
	if (aSince.z < -1.5) return grown(aSince.x, past) > aSince.y && 5.0 * past.g > 1.8;
	return !(aSince.y < 0.32 && camped(aSince.x, past)) && grown(aSince.x, past) < aSince.y && past.b > aSince.z * (aYear.z > 1.5 ? 0.3 : 1.0);
}
// The crown's radius and the height. The woods beside the fields are cut to the stool every 15 years, a stand at a time, and shoot again (TIME-050).
vec2 sized() {
	vec4 past = texture(uPast, uOrigin + aTree.xy / uBounds);
	float age = fract(uYear / 15.0 + aYear.z);
	return aYear.z < 1.5 || 5.0 * past.g < 1.8 || grown(aSince.x, past) < 0.3 ? aTree.zw : vec2(0.6 + 1.8 * age, 1.2 + 6.3 * age);
}
float standing() {
	vec2 at = uOrigin + aTree.xy / uBounds;
	bool stood = there(texture(uBefore, at)), stands = there(texture(uPast, at));
	// Those who build a house fetch its timber from the nearest wood: here and there a tree in every ten years, and a young one comes up after it.
	if (stands && aSince.y > 1.5 && aLook.x < 7.5 && grown(aSince.x, texture(uPast, at)) > 0.3) {
		float turn = fract(aLook.y * 91.7 + floor(uYear / 10.0) * 0.0309);
		if (turn < 0.06) return turn < 0.03 ? -1.0 : 0.5;
	}
	return stands ? (stood || aLook.x > 9.5 ? 1.0 : 0.5) : stood && aLook.x < 7.5 && aSince.y > 0.06 ? -1.0 : 0.0; // a road is cleared of its stumps
}

// How tall it stands now: nothing grows from afar, on lava or by a crater.
float grownHere() {
	float grown = uGrown * treesHere(vMpp);
	for (int k = 0; k < 4; k++) if (length(uCorner + aTree.xy - uWorks[k].xy) < uWorks[k].z * (0.85 + 0.3 * fract(aGround * 7.7))) return 0.0; // ragged at its edge
	for (int k = 0; k < 2; k++) {
		vec2 at = uCorner + aTree.xy;
		if (aGround < uLakes[k].w && length(at - uLakes[k].xy) < uLakes[k].z && dot(at - uDams[k].xy, uDams[k].zw) > 0.0) return 0.0; // drowned
	}
	vec2 fire = uCorner + aTree.xy - uFire.xy;
	if (grown == 0.0 || !nearFire(fire) || fract(aLook.y * 7.7) > uFlame.y) return grown;
	vec4 lava = lavaAt(fire);
	return length(fire) > 1200.0 && lava.w > 15.0 && lava.x > 3.0 * flowWidth(lava.z) + 15.0 ? grown : 0.0;
}

// Where the crown's top stands relative to the trunk's base: its lean, swaying a little in the wind.
vec2 crownOffset() {
	float sway = 0.05 * (aTree.w / 25.0) * sin(uTime * (1.3 + 0.4 * aLook.y) + aLook.y * 40.0 + aTree.x * 0.05);
	return aLook.zw + vec2(0.9, 0.35) * sway;
}
`;

const crownVertex = /* glsl */ `${vertexHead}
${seasonLibrary}
flat out float vLeafless;
flat out float vSnow;
flat out float vOpen; // 0 to 1 as it gives way to the eye
out vec3 vAt;      // on the crown, metres east, south and up from the tree's foot
out vec3 vNormal;
out vec2 vCorner;  // on a bough, -1 to 1 across it
flat out float vWide; // a bough's half width, m; 0 on the rest of the tree
flat out float vDown; // how far down the crown, 0 to 1
flat out vec3 vColour;
flat out float vBloom;
flat out float vTrunk;

void main() {
	gl_Position = place(uCorner + aTree.xy, aGround);
	float stands = standing(), grown = grownHere() * abs(stands);
	if (grown == 0.0) return;
	// Trees close to the eye give way, and right above the ground all before what is looked at; to the sun none do.
	vOpen = uCast.w > 0.0 ? 0.0 : max(smoothstep(0.8, 0.74, vAway) * smoothstep(62.0, 52.0, uDist), smoothstep(0.5, 0.44, vAway));
	float now = aYear.x - uSeason.x * aYear.y;
	vLeafless = min(aYear.z, 1.0) * leafless(now);
	vSnow = snowed(now, 1000.0);
	int shape = int(aLook.x + 0.5);
	bool palm = shape == 7 || shape == 9;
	vec2 big = sized();
	float R = big.x, H = big.y, deep = H * crownDepth(shape, R, H), u = aPosition.z;
	// No two trees have their boughs in the same places.
	float spin = 6.2832 * fract(aLook.y * 13.7), own = fract(sin(dot(aPosition, vec3(12.99, 78.23, 37.7)) + aLook.y * 90.0) * 4375.85);
	vec2 dir = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * aPosition.xy;
	vec3 at;
	vTrunk = u > 1.5 ? 1.0 : 0.0;
	vNormal = vec3(dir, 0.0);
	vWide = 0.0;
	if (stands < 0.0) {
		// A stump: the crown's core drawn as a short log.
		if (vTrunk > 0.5 || aBough.z > 0.0) return;
		float r = 0.15 + H / 60.0;
		at = vec3(dir * r * (u < 0.5 ? 1.0 : 1.2), u < 0.5 ? 0.5 : -0.2);
		vTrunk = 2.0;
		vNormal = vec3(dir * r, r);
	} else if (vTrunk > 0.5) {
		// The trunk: thicker at the foot, up into the crown; boulders and shrubs have none.
		bool up = u > 2.5;
		at = vec3(dir * (up ? 0.0 : 1.0) * (0.08 + H / 90.0) * (shape == 8 || shape == 10 ? 0.0 : 1.0), up ? (palm ? H : H - 0.4 * deep) : -0.4);
		if (up) at.xy += crownOffset();
	} else {
		float round_ = 3.1416 * u, wide = sin(round_), down = 0.5 - 0.5 * cos(round_);
		if (palm) {
			wide = min(1.25 * u, 1.0);
			down = 0.55 * R / deep * wide * wide;
		} else if (shape == 0) {
			wide = u < 0.85 ? u / 0.85 : 3.0 * (1.0 - u); // a spire's skirt
			down = u;
			vNormal = vec3(dir, 0.4);
		} else {
			if (shape == 5) wide = pow(wide, 0.6) * (0.55 + 0.45 * u);
			if (shape == 6) wide = pow(wide, 0.6);
			if (shape == 4 && u > 0.5) wide = mix(1.0, wide, 0.5); // willows hang
			vNormal = vec3(dir * sin(round_), cos(round_) * 2.0 * R / deep);
		}
		bool leafy = !palm && shape != 10;
		if (!palm) {
			// No crown is round: boughs reach further on some sides.
			float turn = atan(dir.y, dir.x + 1e-5), a = aLook.y * 90.0;
			wide *= 1.0 + (shape == 0 || shape == 5 ? 0.06 : 0.2) * (sin(2.0 * turn + a + 3.0 * u) + sin(3.0 * turn + 1.7 * a - 4.0 * u));
		}
		at = vec3(dir * wide * R, H - deep * down);
		if (aBough.z > 0.0) {
			// Boughs face the eye, around the core. Those of spires reach out from the trunk, drooping.
			if (!leafy) return;
			vec3 across = vec3(viewMatrix[0][0], -viewMatrix[1][0], viewMatrix[2][0]);
			vec3 along = vec3(viewMatrix[0][1], -viewMatrix[1][1], viewMatrix[2][1]);
			vWide = aBough.z * R * (0.8 + 0.4 * own);
			vec2 size = vec2(vWide);
			if (shape == 0) {
				vWide = (0.15 + 0.6 * wide) * R;
				vec2 out_ = vec2(dot(vec3(dir, -0.4), across), dot(vec3(dir, -0.4), along));
				float far = length(out_);
				out_ = far > 0.01 ? out_ / far : vec2(1.0, 0.0);
				across = out_.x * across + out_.y * along;
				along = cross(normalize(vView), across);
				size = vWide * vec2(max(far, 0.6), 0.7);
				at.xy *= 0.5;
			} else {
				if (shape == 5) size *= vec2(0.7, 1.1);
				at = mix(vec3(0.0, 0.0, H - 0.5 * deep), at, (shape == 5 ? 0.66 : 0.68) + (shape == 5 ? 0.2 : 0.38) * fract(own * 7.3));
			}
			// However tall and slim the tree, its boughs leave no gaps.
			if (shape == 0 || shape == 5) size.y = max(size.y, 0.2 * deep * aBough.z * aBough.z);
			at += aBough.x * size.x * across + aBough.y * size.y * along;
		} else if (leafy) {
			float core = (shape == 1 || shape == 3 || shape == 0 ? 0.4 : shape == 5 ? 0.78 : 0.66) * (1.0 - 0.7 * vLeafless);
			at = mix(vec3(0.0, 0.0, H - 0.5 * deep), at, vec3(core, core, shape == 0 || shape == 5 ? 0.97 : core));
		}
		at.xy += crownOffset();
	}
	gl_Position = place(uCorner + aTree.xy + grown * at.xy, aGround + grown * at.z / uLift);
	vAt = vec3(at.xy - (vTrunk > 0.5 ? vec2(0.0) : crownOffset()), at.z);
	vCorner = aBough.xy;
	vDown = u;
	vShape = aLook.x;
	vSeed = aLook.y;
	vRadius = R;
	vHeight = H;
	vColour = aYear.z > 0.5 ? turning(aColour.rgb, now, fract(aLook.y * 7.0)) : aColour.rgb;
	vBloom = aColour.a < 4.5 || uSeason.y < 0.0 ? aColour.a : 0.0;
}
`;

const crownFragment = /* glsl */ `${common}
${lightLibrary}
in vec3 vAt;
in vec3 vNormal;
in vec2 vCorner;
flat in float vWide;
flat in float vDown;
flat in vec3 vColour;
flat in float vBloom;
flat in float vTrunk;
flat in float vLeafless;
flat in float vSnow;
flat in float vOpen;
uniform sampler2D uFoliage;
uniform mat4 viewMatrix;
uniform vec4 uCast;
out vec4 outColour;
${airLibrary.replace(/^in .*$/gm, '')}

// A palm from above, p in crown radii: how much of the pixel it covers, the way it faces, its colour and brightness.
float palm(vec2 p, int shape, inout vec3 n, inout vec3 colour, inout float tone) {
	// Palms: feathered fronds arching out of the crown, lower ones older and drooping; date palms (9) more of
	// them, stiffer and grey.
	bool date = shape == 9;
	float r = length(p), th = atan(p.y, p.x), px = vMpp / vRadius;
	float count = date ? 14.0 + floor(rnd(1.0) * 5.0) : 7.0 + floor(rnd(1.0) * 4.0);
	float bend = (rnd(2.0) - 0.5) * (date ? 0.5 : 1.3);
	float best = -1.0;
	float alpha = 0.0;
	n = vec3(0.0, 0.0, 1.0);
	for (int k = 0; k < 19; k++) {
		float fk = float(k);
		if (fk >= count) break;
		float phi = TAU * (vSeed * 7.0 + (fk + 0.35 * rnd(fk + 10.0)) / count);
		float len = mix(0.75, 1.0, rnd(fk + 30.0));
		float lower = mod(fk, 2.0);
		float dth = mod(th - phi - bend * r + 3.14159265, TAU) - 3.14159265;
		float along = r * cos(dth) / len;
		float across = r * sin(dth);
		if (along <= 0.0 || along >= 1.0) continue;
		float w = (date ? 0.13 : 0.2) * pow(sin(3.14159 * min(along * 1.15, 1.0)), 0.6);
		float rib = abs(across);
		// Leaflets angled back from the rib, fading once they are under a few pixels apart.
		float pairs = date ? 16.0 : 11.0;
		float leaflets = fract(along * len * pairs - rib * 7.0);
		float sharp = smoothstep(2.0, 4.0, len / pairs / px);
		float leaf = smoothstep(w + px, w - px, rib) * mix(1.0, smoothstep(0.2, 0.4, leaflets), sharp);
		float cover = max(leaf, smoothstep(0.02 + px, 0.02, rib));
		float z = (1.0 - 0.35 * lower) * sin(3.14159 * along) - 0.2 * lower;
		if (cover > 0.3 && z > best) {
			best = z;
			vec2 dir = vec2(cos(phi + bend * r), sin(phi + bend * r));
			vec2 aside = vec2(-dir.y, dir.x) * sign(across);
			n = normalize(vec3(-dir * cos(3.14159 * along) * 0.9 + aside * 0.45, 1.0));
			tone = 0.8 * (1.0 - 0.25 * lower) * mix(1.0, 0.8 + 0.3 * leaflets, sharp);
			colour = mix(vColour, vec3(0.55, 0.47, 0.25), (date ? 0.35 : 0.2) * lower * smoothstep(0.6, 1.0, along));
		}
		alpha = max(alpha, cover);
	}
	// The crown's heart: the shaft, with a cluster of nuts on coconut palms.
	if (r < 0.1) {
		alpha = 1.0;
		n = normalize(vec3(p * 3.0, 1.0));
		colour = date ? vec3(0.42, 0.36, 0.22) : vec3(0.4, 0.42, 0.18);
		tone = date ? 1.0 : 0.8;
	}
	return alpha;
}

void main() {
	if (vOpen > fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))))) discard;
	if (vTrunk > 1.5) {
		// Bark, and on top the pale wood with its rings.
		float r = length(vAt.xy) / vNormal.z, top = step(0.49, vAt.z);
		vec3 wood = mix(vec3(0.76, 0.6, 0.4), vec3(0.62, 0.45, 0.28), 0.5 + 0.5 * sin(40.0 * r)) * (r > 0.88 ? 0.5 : 1.0);
		outColour = vec4(air(shown(lit(mix(vec3(0.33, 0.26, 0.2), wood, top), daylight(top > 0.5 ? SUN.z : dot(normalize(vec3(vNormal.xy, 0.0)), SUN), top, 1.0, 0.8), vec3(0.0))), vMpp), 1.0);
		return;
	}
	if (vTrunk > 0.5) {
		if (vRadius < 2.0 * vMpp) discard;
		outColour = vec4(air(lit(vec3(0.36, 0.3, 0.25), daylight(dot(normalize(vNormal), SUN), 0.0, 0.6, 0.6), vec3(0.0)), vMpp), 1.0);
		return;
	}
	int shape = int(vShape + 0.5);
	vec3 n = normalize(vNormal);
	vec3 colour = vColour;
	float tone = 1.0, alpha = 1.0, sun = 1.0, sky = 1.0;
	if (shape == 7 || shape == 9) {
		n = vec3(0.0, 0.0, 1.0);
		alpha = palm(vAt.xy / vRadius, shape, n, colour, tone);
	} else if (vWide > 0.0) {
		// A bough: a puff of leaves with a ragged edge, lit as its part of the crown and as a lump of its own.
		float r = dot(vCorner, vCorner);
		if (r > 1.0) discard;
		vec2 at = vCorner * vWide / ${FOLIAGE}.0 * (shape == 0 ? vec2(2.0, 1.4) : vec2(1.0));
		vec4 leaf = texture(uFoliage, at + 7.0 * vNormal.xy + vSeed * vec2(37.0, 53.0), -1.2);
		// Close up, sprays of single leaves.
		float fine = smoothstep(0.4, 0.15, vMpp);
		if (fine > 0.0) {
			vec4 spray = texture(uFoliage, 3.7 * at + 5.0 * vNormal.yz, -1.0);
			leaf.xyz += fine * vec3(0.6 * (spray.xy - 0.5), 0.55 * (spray.z - 0.38));
		}
		alpha = smoothstep(-0.05, 0.05, leaf.z - mix(shape == 1 || shape == 3 || shape == 6 ? 0.3 : 0.1, 0.85, r) - 0.3 * vLeafless);
		vec3 across = vec3(viewMatrix[0][0], -viewMatrix[1][0], viewMatrix[2][0]);
		vec3 along = vec3(viewMatrix[0][1], -viewMatrix[1][1], viewMatrix[2][1]);
		vec2 bulge = 0.5 * vCorner - 3.2 * (leaf.xy - 0.5);
		n = normalize(n + bulge.x * across + bulge.y * along);
		float low = smoothstep(0.3, 1.0, vDown);
		tone = (0.9 + 0.2 * fract(7.3 * dot(vNormal, vec3(3.1, 5.7, 1.9)) + vSeed * 9.0)) * (0.9 + 0.2 * leaf.w);
		sky = (0.45 + leaf.z) * (1.0 - 0.5 * low);
		sun = smoothstep(0.0, 0.4, leaf.z) * (1.0 - 0.3 * low);
		colour *= mix(vec3(0.8, 0.88, 0.95), vec3(1.2, 1.16, 0.9), smoothstep(0.15, 0.65, leaf.z)); // young leaves at the tips are lighter and yellower
		if (vBloom > 0.5) {
			int b = int(vBloom + 0.5);
			vec3 flower = b == 1 ? vec3(0.78, 0.16, 0.15) : b == 2 ? vec3(0.93, 0.52, 0.12) : b == 3 ? vec3(0.95, 0.83, 0.25) : b == 4 ? vec3(0.62, 0.36, 0.72) : vec3(0.95, 0.86, 0.86);
			colour = mix(colour, flower, 0.8 * smoothstep(0.3, 0.55, leaf.z) * (1.0 - low));
		}
	} else {
		// The foliage on each of three sides, by how squarely it faces them: no side is ever stretched.
		vec3 w = pow(abs(n), vec3(4.0)), q = (shape == 5 ? vec3(4.0, 4.0, 1.5) : vec3(1.0)) * vAt / ${FOLIAGE}.0 + vSeed * vec3(37.0, 53.0, 71.0);
		vec4 leaf = (w.z * texture(uFoliage, q.xy) + w.x * texture(uFoliage, q.yz) + w.y * texture(uFoliage, q.xz)) / (w.x + w.y + w.z);
		if (shape == 10) {
			// Boulder: a lump in broken faces, with lichen.
			n = normalize(floor(n * 2.0 + 3.0 * (leaf.w - 0.5) + 0.5) + 0.3 * n);
			tone = 0.85 + 0.3 * leaf.z;
			colour = mix(colour, colour * vec3(0.9, 1.0, 0.7), smoothstep(0.5, 0.7, leaf.w));
		} else {
			// The heart of the crown, in the shade of its boughs; a spire's shows between them.
			bool spire = shape == 0 || shape == 5;
			sun = (spire ? 0.9 : 0.35) * smoothstep(0.2, 0.6, leaf.z);
			sky = 0.2 + (spire ? 1.0 : 0.8) * leaf.z * leaf.z;
			if (spire) {
				n = normalize(n - 2.4 * (leaf.x - 0.5) * vec3(-n.y, n.x, 0.0) - vec3(0.0, 0.0, 1.6 * (leaf.y - 0.5)));
				tone = 0.7 + 0.7 * leaf.z;
			}
		}
	}
	if (uCast.w > 0.0) {
		if (alpha * GROW < 0.5) discard;
		outColour = vec4(0.0);
		return;
	}
	tone *= 1.0 + 0.25 * vLeafless; // light falls through bare boughs
	colour = mix(colour, vec3(0.88, 0.91, 0.95), vSnow * 0.9 * smoothstep(shape == 10 ? 0.35 : 0.1, 0.8, n.z + 0.3 * (tone - 1.0)));
	alpha *= GROW;
	if (alpha < 0.12) discard;
	// Leaves let some light through, so a crown's far side isn't black.
	float face = shape == 10 ? dot(n, SUN) : (dot(n, SUN) + 0.6) / 1.6;
	// Looking towards the sun, the thin edges of a crown glow.
	float glow = vWide > 0.0 ? pow(max(-dot(normalize(vView), SUN), 0.0), 3.0) * dot(vCorner, vCorner) * (1.0 - vSnow) : 0.0;
	colour = mix(colour, colour * vec3(1.35, 1.45, 0.6), min(glow, 1.0));
	face = max(face, 0.9 * glow);
	if (shape != 10) colour = mix(vec3(dot(colour, vec3(0.3, 0.6, 0.1))), colour, 0.82);
	// Alpha becomes the share of the pixel's samples covered, so crowns need no sorting.
	outColour = vec4(air(shown(lit(colour * tone, daylight(face, n.z, sun, sky), vec3(0.0))), vMpp), alpha);
}
`;

interface Form {
	position: number[];
	bough: number[];
	index: number[];
}

/**
 * A tree: a core in rings this far down the crown, 0 at the top to 1, each in `sides` steps; boughs spread evenly around it
 * like the seeds of a sunflower; and a three-sided trunk under it, ending in a point.
 */
function tree(rings: number[], sides: number, boughs: number): Form {
	const position = [0, 0, 0];
	const index: number[] = [];
	const ring = (down: number, steps: number, shift = 0) => {
		for (let s = 0; s < steps; s++) {
			const a = ((s + shift) / steps) * 2 * Math.PI;
			position.push(Math.cos(a), Math.sin(a), down);
		}
	};
	rings.forEach((down, k) => {
		ring(down, sides, (k % 2) / 2);
		for (let s = 0; s < sides; s++) {
			const [here, next] = [1 + k * sides + s, 1 + k * sides + ((s + 1) % sides)];
			if (k === 0) index.push(0, here, next);
			else index.push(here - sides, here, next - sides, next - sides, here, next);
		}
	});
	const foot = position.length / 3;
	ring(2, 3);
	ring(3, 1);
	for (let s = 0; s < 3; s++) index.push(foot + s, foot + ((s + 1) % 3), foot + 3);
	const bough = position.map(() => 0);
	for (let k = 0; k < boughs; k++) {
		const a = k * 2.39996;
		const down = Math.acos(1 - (1.8 * (k + 0.5)) / boughs) / Math.PI;
		const corner = position.length / 3;
		for (const [x, y] of [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1]
		]) {
			position.push(Math.cos(a), Math.sin(a), down);
			bough.push(x, y, 2.7 / Math.sqrt(boughs));
		}
		index.push(corner, corner + 1, corner + 2, corner, corner + 2, corner + 3);
	}
	return { position, bough, index };
}

/** Trees by level of detail, with the metres a device pixel must cover for each to do. */
const FORMS: [least: number, Form][] = [
	[0.3, tree([0.8], 5, 7)],
	[0.1, tree([0.35, 0.85], 5, 14)],
	[0, tree([0.2, 0.45, 0.7, 1], 8, 36)]
];

/** The trees of a tile. */
export type Trees = ReturnType<typeof treeMeshes>;

/** A tile's trees, from plantTrees' output. */
export function treeMeshes(shared: Shared, trees: Float32Array) {
	const buffer = new InstancedInterleavedBuffer(trees, TREE_STRIDE);
	const instanced = ({ position, bough, index }: Form) => {
		const geometry = new InstancedBufferGeometry();
		geometry.instanceCount = trees.length / TREE_STRIDE;
		geometry.setAttribute('aPosition', new Float32BufferAttribute(position, 3));
		geometry.setAttribute('aBough', new Float32BufferAttribute(bough, 3));
		for (const [name, size, offset] of [
			['aTree', 4, 0],
			['aLook', 4, 4],
			['aColour', 4, 8],
			['aGround', 1, 12],
			['aYear', 3, 13],
			['aSince', 3, 16]
		] as const)
			geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, size, offset));
		geometry.setIndex(index);
		return geometry;
	};
	const forms = FORMS.map(([, form]) => instanced(form));
	const uniforms = {
		...shared,
		uCorner: { value: [0, 0] },
		uOrigin: { value: [0, 0] },
		uGrown: { value: 0 }
	};
	const material = new RawShaderMaterial({
		glslVersion: GLSL3,
		vertexShader: crownVertex,
		fragmentShader: crownFragment,
		uniforms,
		alphaToCoverage: true,
		side: DoubleSide,
		// The alpha is for coverage alone, and leaves what finish.ts takes it for as it is.
		blending: CustomBlending,
		blendSrc: OneFactor,
		blendDst: ZeroFactor,
		blendSrcAlpha: ZeroFactor,
		blendDstAlpha: OneFactor
	});
	const crowns = new Mesh(forms[0], material);
	crowns.renderOrder = -1; // before the ground, so that it isn't shaded where trees hide it (PERF-006); so are houses
	crowns.frustumCulled = false;
	crowns.layers.enable(CASTS);
	const group = new Group().add(crowns);
	return {
		group,
		uniforms,
		/** Picks the crowns' geometry for a nearest device pixel of `mpp` metres. */
		level: (mpp: number) => {
			crowns.geometry = forms[FORMS.findIndex(([least]) => mpp >= least)];
		},
		destroy: () => {
			for (const form of forms) form.dispose();
			material.dispose();
		}
	};
}
