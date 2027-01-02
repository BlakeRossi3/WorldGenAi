import {
	CustomBlending,
	DataTexture,
	DoubleSide,
	FloatType,
	Group,
	InstancedBufferGeometry,
	LinearMipmapLinearFilter,
	RepeatWrapping,
	WebGLRenderTarget,
	InterleavedBufferAttribute,
	Float32BufferAttribute,
	GLSL3,
	Mesh,
	OneFactor,
	RGBAFormat,
	RawShaderMaterial,
	Uint16BufferAttribute,
	ZeroFactor
} from 'three';
import { picture, type Easel } from './easel.ts';
import { inCells, settle } from './cull.ts';
import { cellLibrary } from './cellular.ts';
import { library } from './water.ts';
import { seasonLibrary } from './seasons.ts';
import { pastLibrary } from './past.ts';
import { TREE_STRIDE } from './vegetation.ts';
import { lavaMapLibrary } from './lava.ts';
import { airLibrary, lightLibrary, placeLibrary, treeLibrary, type Shared } from './space.ts';
import { scanLibrary } from './scans.ts';
import crowns from './scans/crowns.json';
import { CASTS } from './sun.ts';

/*
 * Trees (D-022, D-035, D-050, D-107): one instance a tree. Its boughs are photographs of scanned trees (scans.ts) that face the
 * eye and grow outwards, around a dark core wrapped in one texture of foliage; from near by, limbs carry them. A palm's fronds arch
 * out of its top. The sun sees them too, for their shadows (sun.ts).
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
in vec3 aPosition; // the way out from the trunk, and how far down the crown, 0 to 1; on the trunk 2 at its foot, 3 on top; on a limb 4 at the trunk, 5 at its end
in vec4 aBough;    // on a bough: its corner across and up, -1 to 1, its half width in crown radii, else 0, and its number; on a limb the way from its middle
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
uniform sampler2D uCrowns; // real trees (crowns.py), one a row: 7, 14 and 36 boughs, each its place in the crown and its size, and both ends of 14 limbs with their girth
${placeLibrary}
${treeLibrary}
${depthLibrary}
${lavaMapLibrary}
${pastLibrary}
flat out float vShape;
flat out float vSeed;
flat out float vRadius;
flat out float vHeight;
float fallen = 0.0; // how far it has tipped over under the axe, radians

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
		if (turn > 0.97 && aTree.w > 7.0 && aYear.z < 1.5 && aSince.x < 250.5 && fract(aLook.y * 57.3) < 0.5) {
			// The woodcutters are at this one (life.ts).
			float at_ = felling(aLook.y, uTime);
			fallen = 1.35 * pow(clamp((at_ - 0.1) * 200.0, 0.0, 1.0), 2.0);
			return at_ < 0.2 ? 1.0 : at_ < 0.9 ? -1.0 : 10.0 * at_ - 9.0;
		}
	}
	return stands ? (stood || aLook.x > 9.5 ? 1.0 : 0.5) : stood && aLook.x < 7.5 && aSince.y > 0.06 ? -1.0 : 0.0; // a road is cleared of its stumps
}

// How tall it stands now: nothing grows from afar, on lava or by a crater.
float grownHere() {
	float grown = uGrown * (aSince.z < -1.5 ? 1.0 - smoothstep(3.0, 4.1, vMpp * uSharp) : treesHere(vMpp)); // those people keep stand alone, and show from further off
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
flat out vec2 vSpin; // which way on its picture is outwards
flat out int vLeaf; // which picture, or -1 for a palm's frond
flat out int vBark; // 1 on the trunk and the limbs, 2 on a stump
flat out float vDown; // how far down the crown, 0 to 1
flat out vec3 vColour;
flat out float vBloom;

// Its crown: how far it reaches, where its top is, how deep it hangs, and how the real tree is turned.
float R, H, deep;
mat2 turned;
vec4 real(int k) { return texelFetch(uCrowns, ivec2(k, int(fract(aLook.y * 29.3) * float(textureSize(uCrowns, 0).y))), 0); }
vec3 hung(vec3 p) { return vec3(turned * p.xy * R, H - deep * (1.0 - p.z)); }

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
	(R = big.x, H = big.y, deep = H * crownDepth(shape, R, H));
	float u = aPosition.z;
	// No two trees have their boughs in the same places.
	bool airy = shape > 0 && shape < 5 || shape == 6; // its boughs are where a real tree has them
	float spin = 6.2832 * fract(aLook.y * 13.7), own = fract(sin(dot(aPosition, vec3(12.99, 78.23, 37.7)) + aLook.y * 90.0) * 4375.85);
	turned = mat2(cos(spin), sin(spin), -sin(spin), cos(spin));
	vec2 dir = turned * aPosition.xy;
	vec3 at, card = vec3(0.0); // where a bough is, and its corner from there, which faces the eye however the tree lies
	vBark = u > 1.5 ? 1 : 0;
	vNormal = vec3(dir, 0.0);
	vWide = 0.0;
	vSpin = vec2(0.0, 1.0);
	vLeaf = 0;
	vCorner = aBough.xy;
	float girth = (0.08 + H / 90.0) * (shape == 8 || shape == 10 ? 0.0 : 1.0);
	if (stands < 0.0) {
		// A stump: the crown's core drawn as a short log.
		if (u > 1.5 || aBough.z > 0.0) return;
		float r = 0.15 + H / 60.0;
		at = vec3(dir * r * (u < 0.5 ? 1.0 : 1.2), u < 0.5 ? 0.5 : -0.2);
		vBark = 2;
		vNormal = vec3(dir * r, r);
	} else if (u > 3.5) {
		// A limb, from the trunk into the crown.
		if (shape == 0 || shape > 4 && shape != 6) return;
		vec4 tip = real(57 + 2 * int(aBough.w)), fork = real(58 + 2 * int(aBough.w)), end = u < 4.5 ? fork : tip;
		tip.xyz = hung(tip.xyz), fork.xyz = hung(fork.xyz);
		vec3 way = normalize(tip.xyz - fork.xyz), aside = normalize(cross(way, vec3(0.3, 0.2, 1.0)));
		at = u < 4.5 ? fork.xyz : tip.xyz;
		at.xy += crownOffset() * smoothstep(-0.15, 0.2, end.z);
		vNormal = aside * aBough.x + cross(way, aside) * aBough.y;
		at += vNormal * girth * 0.8 * end.w;
	} else if (u > 1.5) {
		// The trunk: thicker at the foot, up into the crown; boulders and shrubs have none.
		bool up = u > 2.5;
		at = vec3(dir * (up ? palm ? 0.7 : airy ? 0.75 : 0.25 : 1.0) * girth, up ? (palm ? H : H - (airy ? 0.8 : 0.35) * deep) : -0.4);
		if (up) at.xy += crownOffset() * (airy ? 0.0 : 1.0);
	} else if (palm) {
		// Fronds, each of so many pieces along it: the young ones stand up, the old ones hang.
		if (aBough.z == 0.0) return;
		float count = floor(pow(2.7 / aBough.z, 2.0) + 0.5), pieces = count > 10.0 ? 2.0 : 1.0, fronds = floor(count / pieces), frond = mod(aBough.w, fronds);
		float s = (floor(aBough.w / fronds) + 0.5 + 0.5 * aBough.y) / pieces, age = frond / fronds, turn = 2.39996 * frond + 6.2832 * fract(aLook.y * 13.7);
		if (frond >= fronds || aBough.w >= fronds * pieces) return;
		vec2 out_ = vec2(cos(turn), sin(turn));
		float rise = mix(1.25, -0.15, age), fall = mix(0.95, 0.75, age), slope = rise - 2.0 * fall * s;
		vec3 aside = normalize(vec3(-out_.y, out_.x, 0.5 * sin(5.0 * frond)));
		vWide = 0.18 * R;
		at = vec3(out_ * R * (s - 0.15 * s * s * (1.0 + rise)), H + R * (rise * s - fall * s * s) * 0.8) + aside * aBough.x * vWide;
		at.xy += crownOffset() * (1.0 + s);
		vNormal = normalize(vec3(-out_ * slope, 1.0) + 0.3 * aBough.x * aside);
		vCorner = vec2(aBough.x, s);
		vLeaf = -1;
		u = age;
	} else {
		float round_ = 3.1416 * u, wide = sin(round_), down = 0.5 - 0.5 * cos(round_);
		if (shape == 0) {
			wide = u < 0.85 ? u / 0.85 : 3.0 * (1.0 - u); // a spire's skirt
			down = u;
			vNormal = vec3(dir, 0.4);
		} else {
			if (shape == 5) wide = pow(wide, 0.6) * (0.55 + 0.45 * u);
			if (shape == 6) wide = pow(wide, 0.6);
			if (shape == 4 && u > 0.5) wide = mix(1.0, wide, 0.5); // willows hang
			vNormal = vec3(dir * sin(round_), cos(round_) * 2.0 * R / deep);
		}
		// No crown is round: boughs reach further on some sides.
		float turn = atan(dir.y, dir.x + 1e-5), a = aLook.y * 90.0;
		wide *= 1.0 + (shape == 0 || shape == 5 ? 0.06 : 0.2) * (sin(2.0 * turn + a + 3.0 * u) + sin(3.0 * turn + 1.7 * a - 4.0 * u));
		at = vec3(dir * wide * R, H - deep * down);
		if (aBough.z > 0.0) {
			// Boughs face the eye, around the core. Those of spires reach out from the trunk, drooping.
			if (shape == 10) return;
			vec3 across = vec3(viewMatrix[0][0], -viewMatrix[1][0], viewMatrix[2][0]);
			vec3 along = vec3(viewMatrix[0][1], -viewMatrix[1][1], viewMatrix[2][1]);
			vWide = aBough.z * R * (1.0 + 0.45 * own);
			vec2 size = vec2(vWide);
			vLeaf = shape == 0 ? 3 : shape == 1 ? 2 : shape == 5 || shape == 8 ? 4 : shape == 2 && fract(aLook.y * 37.0) < 0.6 ? 0 : 1;
			if (shape == 0) {
				// It lies as a branch does, turned a little towards the eye.
				vWide = (0.22 + 0.62 * wide) * R;
				across = normalize(vec3(dir, -0.15 - 0.45 * u));
				along = normalize(mix(vec3(-dir.y, dir.x, 0.0) * sign(dot(cross(across, vec3(-dir.y, dir.x, 0.0)), vView) + 1e-4), cross(normalize(vView), across), 0.75));
				size = vWide * vec2(1.0, 1.0) * max(1.0, 1.6 * aBough.z);
				at.xy *= 0.55;
			} else {
				if (shape == 5) size *= vec2(0.7, 1.1);
				if (airy) {
					vec4 place_ = real(int(aBough.w) + (aBough.z > 0.9 ? 0 : aBough.z > 0.6 ? 7 : 21));
					at = hung(place_.xyz);
					float slim = max(1.0, 0.4 * deep / R);
					size = vec2(sqrt(slim), slim) * (vWide = (2.9 - 1.05 * aBough.z) * place_.w * R * (0.85 + 0.3 * own));
					u = 1.0 - place_.z;
					vNormal = vec3(at.xy, 1.2 * (at.z - H + 0.6 * deep)) / R;
				}
				vec3 out_ = vNormal + vec3(0.0, 0.0, shape == 4 ? -0.8 : 0.5);
				float jitter = 1.2 * (fract(own * 17.3) - 0.5);
				vSpin = normalize(vec2(dot(out_, across), dot(out_, along)) + vec2(0.01, 0.02));
				vSpin = mat2(cos(jitter), sin(jitter), -sin(jitter), cos(jitter)) * vSpin;
				if (!airy) at = mix(vec3(0.0, 0.0, H - 0.5 * deep), at, (shape == 5 ? 0.66 : 0.68) + (shape == 5 ? 0.2 : 0.38) * fract(own * 7.3));
			}
			if (vLeafless > 0.1 + 0.75 * fract(own * 5.7)) vLeaf = 5; // one after the other they shed their leaves
			// However tall and slim the tree, its boughs leave no gaps.
			if (shape == 5) size.y = max(size.y, 0.2 * deep * aBough.z * aBough.z);
			card = aBough.x * size.x * across + aBough.y * size.y * along;
			if (shape == 0) (at += card, card = vec3(0.0));
		} else if (shape != 10) {
			if (shape == 0) at = vec3(dir * mix(wide, 0.0, step(0.8, u)) * R, max(at.z, H - 0.86 * deep));
			float core = (airy ? 0.15 : shape == 5 ? 0.72 : 0.6) * (1.0 - vLeafless);
			at = mix(vec3(0.0, 0.0, H - 0.5 * deep), at, vec3(core, core, shape == 0 || shape == 5 ? 0.97 : core));
		}
		at.xy += crownOffset();
	}
	if (fallen > 0.0) {
		vec2 to = vec2(cos(447.99 * aLook.y), sin(447.99 * aLook.y)); // away from who felled it
		float c = cos(fallen), s = sin(fallen);
		at.z -= 0.4;
		at = vec3(at.xy + to * ((c - 1.0) * dot(at.xy, to) + s * at.z), c * at.z - s * dot(at.xy, to) + 0.4);
		vNormal = vec3(vNormal.xy + to * ((c - 1.0) * dot(vNormal.xy, to) + s * vNormal.z), c * vNormal.z - s * dot(vNormal.xy, to));
	}
	at += card;
	gl_Position = place(uCorner + aTree.xy + grown * at.xy, aGround + grown * at.z / uLift);
	vAt = vec3(at.xy - (vBark > 0 ? vec2(0.0) : crownOffset()), at.z);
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
${scanLibrary}
in vec3 vAt;
in vec3 vNormal;
in vec2 vCorner;
flat in float vWide;
flat in float vDown;
flat in vec3 vColour;
flat in float vBloom;
flat in vec2 vSpin;
flat in int vLeaf;
flat in int vBark;
uniform sampler2DArray uBoughs;
flat in float vLeafless;
flat in float vSnow;
flat in float vOpen;
uniform sampler2D uFoliage;
uniform mat4 viewMatrix;
uniform vec4 uCast;
out vec4 outColour;
${airLibrary.replace(/^in .*$/gm, '')}

void main() {
	// It gives way leaf by leaf, so that half gone it is a thin tree.
	if (vOpen > 0.0 && 1.2 * vOpen > texture(uFoliage, (vWide > 0.0 ? 0.5 * vCorner + float(vLeaf) : vAt.xy + vAt.yz) * 1.7 + vSeed).z) discard;
	if (vBark > 1) {
		// Bark, and on top the pale wood with its rings.
		float r = length(vAt.xy) / vNormal.z, top = step(0.49, vAt.z);
		vec3 wood = mix(vec3(0.76, 0.6, 0.4), vec3(0.62, 0.45, 0.28), 0.5 + 0.5 * sin(40.0 * r)) * (r > 0.88 ? 0.5 : 1.0);
		outColour = vec4(air(shown(lit(mix(vec3(0.33, 0.26, 0.2), wood, top), daylight(top > 0.5 ? SUN.z : dot(normalize(vec3(vNormal.xy, 0.0)), SUN), top, 1.0, 0.8), vec3(0.0))), vMpp), 1.0);
		return;
	}
	if (vBark > 0) {
		if (vRadius < 2.0 * vMpp) discard;
		// A palm's is grey, ringed where fronds have been; the rest by its tree's own number from grey to brown.
		bool palm = vShape > 6.5 && vShape < 9.5;
		vec3 n = normalize(vNormal), bark = palm ? vec3(0.5, 0.44, 0.36) * (0.85 + 0.15 * smoothstep(0.2, 0.5, abs(fract(vAt.z / 0.3) - 0.5))) : mix(vec3(0.42, 0.33, 0.25), vec3(0.5, 0.47, 0.42), rnd(3.0));
		vec2 at = vec2(0.5 * atan(vAt.y, vAt.x), vAt.z);
		vec3 tilt = reliefOf(at, BARK);
		n = normalize(n + tilt.x * vec3(-n.y, n.x, 0.0) + vec3(0.0, 0.0, 0.5 * tilt.y));
		// Under its own crown.
		float open = mix(1.0, 0.45, smoothstep(0.35, 0.75, vAt.z / vHeight));
		outColour = vec4(air(shown(lit(bark * scanned(at, BARK), daylight(dot(n, SUN), 0.0, 0.8 * open, 0.8 * open * tilt.z), vec3(0.0))), vMpp), 1.0);
		return;
	}
	int shape = int(vShape + 0.5);
	vec3 n = normalize(vNormal);
	vec3 colour = vColour;
	float tone = 1.0, alpha = 1.0, sun = 1.0, sky = 1.0;
	vec3 across = vec3(viewMatrix[0][0], -viewMatrix[1][0], viewMatrix[2][0]);
	vec3 along = vec3(viewMatrix[0][1], -viewMatrix[1][1], viewMatrix[2][1]);
	if (vLeaf < 0 && vWide > 0.0) {
		// A frond: a rib, and leaflets that leave it towards the tip, too fine to tell apart from afar.
		float side = abs(vCorner.x) * vWide, s = vCorner.y, long_ = s * vRadius, reach = vWide * pow(sin(3.1416 * min(0.06 + 0.94 * s, 1.0)), 0.5) * (1.0 - 0.3 * s);
		float comb = fract((long_ - 0.8 * side) / 0.11), seen = smoothstep(0.2, 0.06, vMpp);
		alpha = smoothstep(0.5, -0.5, (side - reach * (0.85 + 0.15 * hash12(floor(vec2((long_ - 0.8 * side) / 0.11, vCorner.x > 0.0 ? 1.0 : 3.0))))) / vMpp) * mix(0.8, smoothstep(0.55, 0.4, abs(comb - 0.5) * (0.6 + 0.8 * side / vWide)), seen);
		alpha = max(alpha, smoothstep(0.05 + 0.5 * vMpp, 0.02, side));
		if (n.z < 0.0) n = -n;
		n = normalize(n + 0.45 * vec3(sign(vCorner.x) * across.xy, 0.0));
		tone = mix(1.0, 0.75 + 0.5 * comb, seen);
		colour = mix(mix(colour, vec3(0.55, 0.47, 0.25), 0.7 * smoothstep(0.7, 1.0, vDown)), vec3(0.55, 0.55, 0.3), smoothstep(0.06, 0.03, side) * seen);
		sky = mix(1.0, 0.6, vDown);
	} else if (vWide > 0.0) {
		// A bough, lit as its part of the crown, as a lump of its own, and leaf by leaf.
		vec2 beside = vec2(vSpin.y, -vSpin.x);
		vec4 leaf = texture(uBoughs, vec3(0.5 + 0.5 * vec2(dot(vCorner, beside), dot(vCorner, vSpin)), float(vLeaf)));
		float light = (leaf.b - 0.25) / 0.75, wood = smoothstep(0.24, 0.2, leaf.b);
		// Seen from afar gaps and leaves blur into each other: let more of it count, or crowns would thin out.
		float cut = mix(0.45, 0.22, smoothstep(0.02, 0.12, vMpp / vWide));
		alpha = clamp((leaf.a - cut) / max(fwidth(leaf.a), 0.08) + 0.5, 0.0, 1.0);
		vec2 tilt = 2.0 * leaf.rg - 1.0;
		tilt = 0.5 * vCorner + 0.75 * (tilt.x * beside + tilt.y * vSpin);
		n = normalize(n + tilt.x * across + tilt.y * along);
		float low = smoothstep(0.3, 1.0, vDown);
		tone = (0.88 + 0.24 * fract(7.3 * dot(vNormal, vec3(3.1, 5.7, 1.9)) + vSeed * 9.0)) * (0.7 + 0.7 * light);
		sky = (0.5 + 0.7 * light) * (1.0 - 0.45 * low);
		sun = smoothstep(-0.05, 0.4, light) * (1.0 - 0.3 * low);
		colour *= mix(vec3(0.8, 0.88, 0.95), vec3(1.2, 1.16, 0.9), light); // young leaves at the tips are lighter and yellower
		if (vBloom > 0.5) {
			int b = int(vBloom + 0.5);
			vec3 flower = b == 1 ? vec3(0.78, 0.16, 0.15) : b == 2 ? vec3(0.93, 0.52, 0.12) : b == 3 ? vec3(0.95, 0.83, 0.25) : b == 4 ? vec3(0.62, 0.36, 0.72) : vec3(0.95, 0.86, 0.86);
			colour = mix(colour, flower, 0.8 * smoothstep(0.3, 0.6, light) * (1.0 - low));
		}
		if (wood > 0.5) (colour = vLeaf == 5 ? vec3(0.42, 0.36, 0.31) : vec3(0.17, 0.16, 0.1), tone = 1.0, sun = 0.6, sky = 0.6);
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
	colour = mix(colour, vec3(0.88, 0.91, 0.95), vSnow * (vLeaf == 5 ? 0.6 : 0.9) * smoothstep(shape == 10 ? 0.35 : 0.1, 0.8, n.z + 0.3 * (tone - 1.0)));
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

/**
 * A tree: a core in rings this far down the crown, 0 at the top to 1, each in `sides` steps; boughs spread evenly around it
 * like the seeds of a sunflower; a trunk under it of so many sides, and limbs that carry it.
 */
function tree(rings: number[], sides: number, boughs: number, round = 3, limbs = 0) {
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
	const tube = (first: number) => {
		for (let s = 0; s < round; s++) {
			const next = (s + 1) % round;
			index.push(first + s, first + next, first + round + s);
			index.push(first + next, first + round + next, first + round + s);
		}
	};
	ring(2, round);
	ring(3, round);
	tube(foot);
	const bough = new Array<number>((position.length / 3) * 4).fill(0);
	for (let k = 0; k < limbs; k++) {
		tube(position.length / 3);
		const a = k * 2.39996;
		for (const end of [4, 5])
			for (let s = 0; s < round; s++) {
				const b = (2 * Math.PI * s) / round;
				position.push(Math.cos(a), Math.sin(a), end);
				bough.push(Math.cos(b), Math.sin(b), 0, k);
			}
	}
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
			bough.push(x, y, 2.7 / Math.sqrt(boughs), k);
		}
		index.push(corner, corner + 1, corner + 2, corner, corner + 2, corner + 3);
	}
	return {
		position: new Float32BufferAttribute(position, 3),
		bough: new Float32BufferAttribute(bough, 4),
		index: new Uint16BufferAttribute(index, 1)
	};
}

/** Trees by level of detail, with the metres a device pixel must cover for each to do. */
const FORMS: [least: number, ReturnType<typeof tree>][] = [
	[0.3, tree([0.8], 5, 7)],
	[0.1, tree([0.35, 0.85], 5, 14)],
	[0, tree([0.2, 0.45, 0.7, 1], 8, 36, 5, 14)]
];

/** Real crowns: uCrowns. */
const REAL = new DataTexture(
	Float32Array.from(crowns.flat()),
	crowns[0].length / 4,
	crowns.length,
	RGBAFormat,
	FloatType
);
REAL.needsUpdate = true;

/** The trees of a tile. */
export type Trees = ReturnType<typeof treeMeshes>;

/** The trees of a tile `span` metres across, from plantTrees' output. */
export function treeMeshes(shared: Shared, trees: Float32Array, span: number) {
	const uniforms = {
		...shared,
		uCorner: { value: [0, 0] },
		uOrigin: { value: [0, 0] },
		uGrown: { value: 0 },
		uCrowns: { value: REAL }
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
	const group = new Group();
	// A tree may be 45 m tall, and lean out.
	const stands = inCells(trees, TREE_STRIDE, 12, span, 50).map(({ things, around, ...cell }) => {
		const forms = FORMS.map(([, { position, bough, index }]) => {
			const geometry = new InstancedBufferGeometry();
			geometry.instanceCount = things.count;
			geometry.boundingSphere = around;
			geometry.setAttribute('aPosition', position);
			geometry.setAttribute('aBough', bough);
			for (const [name, size, offset] of [
				['aTree', 4, 0],
				['aLook', 4, 4],
				['aColour', 4, 8],
				['aGround', 1, 12],
				['aYear', 3, 13],
				['aSince', 3, 16]
			] as const)
				geometry.setAttribute(name, new InterleavedBufferAttribute(things, size, offset));
			geometry.setIndex(index);
			return geometry;
		});
		const crowns = new Mesh(forms[0], material);
		crowns.renderOrder = -1; // before the ground, so that it isn't shaded where trees hide it (PERF-006); so are houses
		crowns.layers.enable(CASTS);
		group.add(crowns);
		return { crowns, forms, ...cell };
	});
	return {
		group,
		uniforms,
		/** Lays the tile's corner at (x, y) metres from the point looked at, each cell in the form its nearest device pixel asks for: `sees` tells the metres that covers. */
		lay: ([x, y]: number[], sees: (corner: number[], span: number) => number) => {
			uniforms.uCorner.value = [x, y];
			settle(group, [x, y], shared.uLift.value);
			for (const { crowns, forms, corner, wide } of stands) {
				const mpp = sees([x + corner[0], y + corner[1]], wide);
				crowns.geometry = forms[FORMS.findIndex(([least]) => mpp >= least)];
			}
		},
		destroy: () => {
			for (const { forms } of stands) for (const form of forms) form.dispose();
			material.dispose();
		}
	};
}
