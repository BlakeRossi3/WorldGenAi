import {
	CustomBlending,
	DoubleSide,
	Group,
	InstancedBufferGeometry,
	InstancedInterleavedBuffer,
	InterleavedBufferAttribute,
	Float32BufferAttribute,
	GLSL3,
	Mesh,
	OneFactor,
	RawShaderMaterial,
	ZeroFactor
} from 'three';
import { TREE_STRIDE } from './vegetation.ts';
import { airLibrary, lightLibrary, placeLibrary, treeLibrary, type Shared } from './space.ts';

/*
 * Trees (D-022, D-035): one instance a tree, its crown drawn procedurally in the fragment shader from its shape and form
 * seed as seen from above, so no two are alike. That picture is draped over a crown-shaped shell on a trunk, so the tree
 * stands up when the view tilts. A second pass casts each tree's
 * silhouette to the south-east, the way the hills' sun would, so a shadow is as long as its
 * tree is tall. Fine structure (needles, leaflets, leaf clumps) fades out once it falls under a few screen pixels.
 */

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

// Shadows fall south-east, 0.7 of a tree's height long (the sun 55° up: higher than the hills' 35°, so
// long shadows don't hide the forest).
const sun = 'const vec2 SUN = vec2(0.495);';

const vertexHead = /* glsl */ `
precision highp float;
precision highp int;
${sun}
in vec3 aPosition; // on the crown: across and down in crown radii, and 0; on the trunk: its sides, and 1 at its foot, 2 on top
in vec4 aTree;     // x, y (metres from the tile's corner), crown radius, height (m)
in vec4 aLook;     // shape, form seed, lean x, y (m)
in vec4 aColour;   // sunlit foliage rgb, bloom
in vec3 aGround;   // height of the ground, m; its rise over run east and south
uniform float uTime;
uniform vec2 uCorner; // the tile's corner, metres from the point looked at
uniform float uGrown; // 0 to 1 as a new tile's trees spring up
${placeLibrary}
${treeLibrary}
flat out float vShape;
flat out float vSeed;
flat out float vRadius;
flat out float vHeight;

// Where the crown's top stands relative to the trunk's base: its lean, swaying a little in the wind.
vec2 crownOffset() {
	float sway = 0.05 * (aTree.w / 25.0) * sin(uTime * (1.3 + 0.4 * aLook.y) + aLook.y * 40.0 + aTree.x * 0.05);
	return aLook.zw + vec2(0.9, 0.35) * sway;
}
`;

const crownVertex = /* glsl */ `${vertexHead}
out vec2 vP;
out float vDrop; // metres below the crown's top
flat out vec2 vSun;
flat out vec3 vColour;
flat out float vBloom;
flat out float vTrunk;

// Height of the crown's shell above the ground at r radii from its middle: spires, domes, flat tops, drooping fronds.
float shell(int shape, float r) {
	float h = aTree.w;
	float side = clamp((r - 1.0) / 0.3, 0.0, 1.0);
	if (shape == 10) return h * (1.0 - 0.75 * r * r); // boulder
	if (shape == 7 || shape == 9) return h - 0.55 * aTree.z * r * r;
	if (shape == 6) return h - 0.16 * h * r * r - 0.1 * h * side;
	// The crown's depth: most of the height of spires and spindles; domes are about as deep as they are wide.
	float deep = shape == 0 ? 0.88 : shape == 5 ? 0.95 : min(0.85, (shape == 1 ? 1.3 : 1.7) * aTree.z / h);
	float t = min(r, 1.0);
	float fall = shape == 0 ? t : shape == 5 ? 0.25 * t + 0.35 * t * t : 0.7 * (1.0 - sqrt(1.0 - 0.98 * t * t));
	return h * (1.0 - deep * (fall + (1.0 - fall) * side));
}

void main() {
	gl_Position = place(uCorner + aTree.xy, aGround.x);
	float grown = uGrown * treesHere(vMpp);
	if (grown == 0.0) return;
	float a = aLook.y * 6.2831853;
	mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
	int shape = int(aLook.x + 0.5);
	vTrunk = aPosition.z > 0.5 ? 1.0 : 0.0;
	vec2 base = uCorner + aTree.xy;
	vec2 top = crownOffset();
	if (vTrunk > 0.5) {
		// The trunk: thicker at the foot, up into the crown; boulders and shrubs have none.
		bool up = aPosition.z > 1.5;
		float thick = (up ? 0.6 : 1.0) * (0.1 + aTree.w / 70.0) * (shape == 8 || shape == 10 ? 0.0 : 1.0);
		float reach = up ? shell(shape, 0.0) - 0.12 * aTree.w * float(shape != 7 && shape != 9) : -0.4;
		gl_Position = place(base + grown * ((up ? top : vec2(0.0)) + aPosition.xy * thick), aGround.x + grown * reach / uLift);
	} else {
		float r = length(aPosition.xy);
		// The shell's outer ring closes the crown from below, drawn in a little.
		float reach = r > 1.0 && r < 1.4 ? (1.0 - 0.5 * (r - 1.0)) / r : 1.0;
		gl_Position = place(base + grown * (top + reach * aPosition.xy * aTree.z), aGround.x + grown * shell(shape, r) / uLift);
		vDrop = aTree.w - shell(shape, r);
	}
	// The crown is drawn in its own turned frame, so the sun is turned with it.
	vP = turn * aPosition.xy;
	vSun = turn * vec2(-0.70710678, -0.70710678);
	vShape = aLook.x;
	vSeed = aLook.y;
	vRadius = aTree.z;
	vHeight = aTree.w;
	vColour = aColour.rgb;
	vBloom = aColour.a;
}
`;

const crownFragment = /* glsl */ `${common}
${lightLibrary}
in vec2 vP;
in float vDrop;
flat in vec2 vSun;
flat in vec3 vColour;
flat in float vBloom;
flat in float vTrunk;
out vec4 outColour;
${airLibrary.replace(/^in .*$/gm, '')}

float px;     // a screen pixel, in crown radii
float detail; // 0 when the crown is a few pixels across, 1 when it is large enough to show its structure

// A crown of lobes around a central one: the highest dome over p wins. d: signed distance to the outline (radii);
// n: the winning dome's normal; h: its height; c: its centre; branch: distance to the branches feeding the lobes.
void lobes(vec2 p, float count, float spread, float size, float flatness, out float d, out vec3 n, out float h, out vec2 c, out float branch) {
	d = 1e3;
	h = -1.0;
	n = vec3(0.0, 0.0, 1.0);
	c = vec2(0.0);
	branch = 1e3;
	for (int k = 0; k < 10; k++) {
		float fk = float(k);
		if (fk > count) break;
		float a = TAU * (fk / count + 0.35 * rnd(fk));
		vec2 centre = k == 0 ? vec2(0.0) : spread * (0.55 + 0.45 * rnd(fk + 20.0)) * vec2(cos(a), sin(a));
		float radius = size * (0.8 + 0.4 * rnd(fk + 40.0)) * (k == 0 ? 1.1 : 1.0);
		vec2 q = p - centre;
		d = min(d, length(q) - radius);
		vec2 along = centre * clamp(dot(p, centre) / max(dot(centre, centre), 1e-4), 0.0, 1.0);
		branch = min(branch, length(p - along));
		float s2 = radius * radius - dot(q, q);
		if (s2 > 0.0) {
			float s = sqrt(s2);
			float z = flatness * s + 0.5 * (1.0 - length(centre));
			if (z > h) {
				h = z;
				n = normalize(vec3(flatness * q / max(s, 0.05), 1.0));
				c = centre;
			}
		}
	}
}

// Leaf clumps: a bumpy normal at roughly 'scale' metres, 'm' metres over the crown, fading with detail.
vec3 clumps(vec3 n, vec2 m, float scale, float strength) {
	m /= scale;
	return normalize(n + vec3(vnoise(m) - 0.5, vnoise(m + 17.3) - 0.5, 0.0) * strength * detail);
}

void main() {
	if (vTrunk > 0.5) {
		if (vRadius < 2.0 * vMpp) discard;
		outColour = vec4(air(vec3(0.24, 0.18, 0.13), vMpp), 1.0);
		return;
	}
	px = vMpp / vRadius;
	detail = smoothstep(2.5, 10.0, 1.0 / px);
	int shape = int(vShape + 0.5);
	vec2 p = vP;
	float r = length(p);
	// Seen from the side, a crown fills its outline, and below its widest it curves back in (under 0 top .. 1 bottom).
	bool open = shape == 6 || shape == 7 || shape == 9;
	float side = open ? 0.0 : smoothstep(0.08, 0.4, 1.0 - normalize(vView).z);
	float under = (r - 1.0) / 0.3;
	if (under > 0.0) {
		if (side < 0.6 || px > 0.15) discard; // sooner, a gap would show between it and the outline
		p *= 0.95 / r;
	}
	float th = atan(p.y, p.x);
	vec3 sun = vec3(vSun * 0.8191, SUN.z);
	// Over the crown's surface, out from its top and down its sides, so that nothing on it smears.
	vec2 metres = p * vRadius * (1.0 + min(vDrop / vRadius, 1.7) / max(length(p), 0.05)) + vSeed * 131.0;

	float d;            // signed distance to the crown's outline, radii
	vec3 n;             // surface normal
	float h = 0.5;      // height within the crown, 0 at its rim to ~1 at its top
	float tone = 1.0;   // brightness of the foliage here
	vec3 colour = vColour;
	float alpha = 1.0;

	if (shape == 10) {
		// Boulder: a rough lump in a few broken faces, lichen on top.
		vec2 q = p * vRadius * 1.3 + vSeed * 40.0;
		d = r - 0.72 - 0.42 * (vnoise(vec2(cos(th), sin(th)) * 1.3 + vSeed * 60.0) - 0.4);
		vec2 face = floor(3.0 * vec2(vnoise(q), vnoise(q + 9.0))) / 2.0 - 0.5;
		n = normalize(vec3(p * 1.1 + 1.1 * face, 0.8));
		h = 1.0 - 0.6 * r;
		tone = mix(1.0, 0.8 + 0.4 * vnoise(metres * 6.0), detail);
		colour = mix(colour, colour * vec3(0.9, 1.0, 0.7), smoothstep(0.55, 0.7, vnoise(metres * 2.0)) * detail);
	} else if (shape == 0) {
		// Spire: a star of branch tips around a bright apex, whorls of branches stepping down to the rim.
		float tips = 12.0 + floor(rnd(1.0) * 9.0);
		float phase = rnd(2.0) * TAU + 0.5 * sin(3.0 * th + rnd(3.0) * TAU);
		float layer = floor(r * 3.5 + rnd(4.0));
		float ridge = 0.5 + 0.5 * cos(tips * th + phase + layer * 2.1 + 1.5 * r);
		float rim = 0.8 + 0.18 * mix(0.6, pow(ridge, 1.5), detail) + 0.08 * (vnoise(vec2(th * 5.0, vSeed * 50.0)) - 0.5);
		d = r - rim;
		h = 1.0 - r;
		vec2 out_ = p / max(r, 1e-3);
		vec2 across = vec2(-out_.y, out_.x);
		n = normalize(vec3(out_ * 1.5 + across * (ridge - 0.5) * 1.2 * detail, 1.0));
		float whorl = smoothstep(0.0, 0.5, fract(r * 3.2 - 0.3 * ridge + rnd(4.0)));
		tone = mix(1.0, (0.7 + 0.45 * ridge) * (0.75 + 0.25 * whorl), detail) * (1.0 + 0.25 * smoothstep(0.2, 0.0, r));
		tone *= mix(1.0, 0.85 + 0.3 * vnoise(metres * 3.0), detail);
	} else if (shape == 2 || shape == 3 || shape == 4 || shape == 8) {
		// Domes of leafy lobes: broadleaves (2), lacy birch and olive (3), willow (4), shrubs (8).
		float count = shape == 8 ? 3.0 + floor(rnd(1.0) * 2.0) : shape == 4 ? 4.0 + floor(rnd(1.0) * 2.0) : 5.0 + floor(rnd(1.0) * 4.0);
		float size = shape == 4 ? 0.62 : shape == 3 ? 0.48 : 0.55;
		vec2 c;
		float branch;
		lobes(p, count, shape == 4 ? 0.38 : 0.45, size, shape == 8 ? 0.6 : 0.8, d, n, h, c, branch);
		d += (vnoise(metres * 1.7) - 0.5) * 0.14 * detail;
		n = clumps(n, metres, shape == 3 ? 0.35 : 0.7, shape == 8 ? 1.0 : 0.8);
		tone = mix(1.0, 0.8 + 0.4 * vnoise(metres * 1.3 + 7.0), detail);
		if (shape == 3) {
			// Sky through small leaves and fine twigs.
			alpha = mix(0.95, smoothstep(0.3, 0.42, vnoise(metres * 1.9)), detail);
		} else if (shape == 4) {
			// Willow: drooping twigs streak the crown outwards from its centre.
			tone *= mix(1.0, 0.72 + 0.5 * vnoise(vec2(th * 9.0, r * 2.2 + vSeed * 9.0)), detail);
			d += (vnoise(vec2(th * 24.0, vSeed * 5.0)) - 0.5) * 0.12 * detail;
		}
		if (vBloom > 0.5) {
			// Flowering crown: blossom over the sunlit tops of the lobes.
			int b = int(vBloom + 0.5);
			vec3 flower = b == 1 ? vec3(0.78, 0.16, 0.15) : b == 2 ? vec3(0.93, 0.52, 0.12) : b == 3 ? vec3(0.95, 0.83, 0.25) : vec3(0.62, 0.36, 0.72);
			float blossom = smoothstep(0.3, 0.55, 0.6 * vnoise(metres * 0.6 + 50.0) + 0.4 * vnoise(metres * 3.0));
			colour = mix(colour, flower, 0.8 * mix(0.6, blossom, detail) * smoothstep(0.0, 0.3, h));
		}
	} else if (shape == 1) {
		// Pine: open tufts of needles; reddish branches show between them.
		vec2 c;
		float branch;
		lobes(p, 5.0 + floor(rnd(1.0) * 4.0), 0.55, 0.36, 0.7, d, n, h, c, branch);
		vec2 q = p - c;
		float needles = vnoise(vec2(atan(q.y, q.x) * 7.0, length(q) * 9.0 + vSeed * 3.0));
		tone = mix(1.0, 0.7 + 0.5 * needles, detail);
		d += (needles - 0.5) * 0.12 * detail;
		if (d > 0.0 && r < 0.8) {
			float wood = smoothstep(0.05 + px, 0.05, branch) * detail;
			if (wood > 0.0) {
				d = -1.0;
				n = vec3(0.0, 0.0, 1.0);
				colour = vec3(0.32, 0.2, 0.13);
				alpha = wood;
			}
		}
	} else if (shape == 5) {
		// Cypress and poplar: one tight, steep, flame-textured spindle.
		vec2 q = p * vec2(1.0, 1.15);
		float lq = length(q);
		d = lq - 0.85 - (vnoise(vec2(th * 5.0, vSeed * 8.0)) - 0.5) * 0.15 * detail;
		h = 1.0 - lq;
		n = normalize(vec3(q / max(sqrt(max(0.72 - lq * lq, 0.0)), 0.1) * 0.9, 1.0));
		n = clumps(n, metres, 0.3, 1.1);
		tone = mix(1.0, 0.75 + 0.45 * vnoise(vec2(th * 4.0, lq * 10.0)), detail);
	} else if (shape == 6) {
		// Umbrella: a flat, wide top of foliage clusters with gaps; the rim's underside in shade.
		d = r - (0.82 + 0.16 * vnoise(vec2(th * 1.6 + vSeed * 20.0, 0.0)) + 0.05 * (vnoise(vec2(th * 12.0, vSeed)) - 0.5) * detail);
		h = 0.9;
		n = clumps(vec3(0.0, 0.0, 1.0), metres, 0.9, 1.2);
		float cluster = 0.6 * vnoise(metres * 0.9) + 0.4 * vnoise(metres * 2.7);
		alpha = mix(0.95, smoothstep(0.22, 0.36, cluster), detail);
		tone = mix(1.0, 0.75 + 0.45 * cluster, detail) * (0.8 + 0.2 * smoothstep(1.0, 0.6, r));
	} else {
		// Palms: feathered fronds arching out of the crown, lower ones older and drooping; date palms (9) more of
		// them, stiffer and grey.
		bool date = shape == 9;
		float count = date ? 14.0 + floor(rnd(1.0) * 5.0) : 7.0 + floor(rnd(1.0) * 4.0);
		float bend = (rnd(2.0) - 0.5) * (date ? 0.5 : 1.3);
		float best = -1.0;
		alpha = 0.0;
		d = 1.0;
		n = vec3(0.0, 0.0, 1.0);
		for (int k = 0; k < 19; k++) {
			float fk = float(k);
			if (fk >= count) break;
			float phi = TAU * (fk + 0.35 * rnd(fk + 10.0)) / count;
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
				vec2 side = vec2(-dir.y, dir.x) * sign(across);
				n = normalize(vec3(-dir * cos(3.14159 * along) * 0.9 + side * 0.45, 1.0));
				tone = (1.0 - 0.25 * lower) * mix(1.0, 0.8 + 0.3 * leaflets, sharp);
				colour = mix(vColour, vec3(0.55, 0.47, 0.25), (date ? 0.35 : 0.2) * lower * smoothstep(0.6, 1.0, along));
				h = z;
			}
			alpha = max(alpha, cover);
		}
		// The crown's heart: the shaft, with a cluster of nuts on coconut palms.
		if (r < 0.1) {
			alpha = 1.0;
			n = normalize(vec3(p * 3.0, 1.0));
			colour = date ? vec3(0.42, 0.36, 0.22) : vec3(0.4, 0.42, 0.18);
			tone = date ? 1.0 : mix(1.0, 0.6 + 0.6 * step(0.5, vnoise(p * 60.0)), detail);
		}
		d = alpha > 0.0 ? -1.0 : 1.0;
	}

	if (shape != 7 && shape != 9 && shape != 10) {
		// Leaves and twigs, once they can be seen: they roughen the crown and its outline.
		vec2 seen = smoothstep(2.0, 5.0, vec2(0.4, 0.15) / vMpp);
		float leaves = seen.x * (vnoise(metres / 0.4) - 0.5) + seen.y * (vnoise(metres / 0.15) - 0.5);
		tone *= 1.0 + 0.55 * leaves;
		d += 0.12 * leaves;
	}
	d -= 0.35 * side;
	if (under > 0.0) {
		d = under - 0.75 + 0.6 * (vnoise(metres / 0.8) - 0.5);
		n = normalize(vec3(p, 0.35));
		h = 0.5 - 0.5 * under;
	} else n = normalize(n + vec3(side * r * p, 0.0)); // its roundness
	float soft = clamp(0.7 * fwidth(d), 1e-4, 0.15); // a pixel's worth of d, more on the shell's steep sides
	float edge = 1.0 - smoothstep(-soft, soft, d);
	alpha *= edge * GROW;
	if (alpha < 0.12) discard;
	// Lit like the ground, the lower parts of the crown in its own shade.
	float occlusion = 0.62 + 0.38 * clamp(h, 0.0, 1.0);
	// Alpha becomes the share of the pixel's samples covered, so crowns need no sorting.
	outColour = vec4(air(lit(colour * tone * occlusion, daylight(dot(n, sun), 1.0, 1.0)), vMpp), alpha);
}
`;

const shadowVertex = /* glsl */ `${vertexHead}
out vec2 vQ;
flat out vec2 vLean;
void main() {
	gl_Position = place(uCorner + aTree.xy, aGround.x);
	float grown = uGrown * treesHere(vMpp);
	if (grown == 0.0) return;
	vec2 top = crownOffset() + SUN * aTree.w; // the crown's top, cast to the south-east
	vec2 low = min(vec2(0.0), top) - aTree.z * 1.3;
	vec2 high = max(vec2(0.0), top) + aTree.z * 1.3;
	vQ = mix(low, high, aPosition.xy / 1.3 * 0.5 + 0.5) * grown;
	// Lying on the slope the tree stands on.
	gl_Position = lifted(place(uCorner + aTree.xy + vQ, aGround.x + dot(aGround.yz, vQ)), 1.5 + 0.1 * aTree.w);
	vLean = crownOffset();
	vShape = aLook.x;
	vSeed = aLook.y;
	vRadius = aTree.z;
	vHeight = aTree.w;
}
`;

const shadowFragment = /* glsl */ `${common}
${sun}
in vec2 vQ;
flat in vec2 vLean;
out vec4 outColour;

float cross2(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }

// Distance to a capsule from pa (radius ra) to pb (radius rb): a stretch of the tree's silhouette.
float capsule(vec2 p, vec2 pa, vec2 pb, float ra, float rb) {
	p -= pa;
	pb -= pa;
	float h = dot(pb, pb);
	float b = ra - rb;
	if (h <= b * b + 1e-4) return min(length(p) - ra, length(p - pb) - rb);
	vec2 q = vec2(dot(p, vec2(pb.y, -pb.x)), dot(p, pb)) / h;
	q.x = abs(q.x);
	vec2 c = vec2(sqrt(h - b * b), b);
	float k = cross2(c, q);
	float m = dot(c, q);
	float n = dot(q, q);
	if (k < 0.0) return sqrt(h * n) - ra;
	if (k > c.x) return sqrt(h * (n + 1.0 - 2.0 * q.y)) - rb;
	return m - ra;
}

// Where height s (0 at the ground, 1 at the top) of the tree casts its shadow; trunks curve into their lean.
vec2 castAt(float s) {
	return vLean * s * s + SUN * vHeight * s;
}

void main() {
	int shape = int(vShape + 0.5);
	// The crown's profile: from height lo to hi, widest at mid; spires taper to their tops.
	float lo = shape == 0 ? 0.08 : shape == 1 ? 0.55 : shape == 5 ? 0.03 : shape == 6 ? 0.74 : shape == 7 || shape == 9 ? 0.9 : shape == 8 || shape == 10 ? 0.0 : shape == 4 ? 0.2 : 0.33;
	float hi = shape == 6 ? 0.98 : 1.0;
	float crown = 1e3;
	for (int i = 0; i < 6; i++) {
		float s0 = mix(lo, hi, float(i) / 6.0);
		float s1 = mix(lo, hi, float(i + 1) / 6.0);
		float x0 = (s0 - lo) / (hi - lo) * 2.0 - 1.0;
		float x1 = (s1 - lo) / (hi - lo) * 2.0 - 1.0;
		float r0 = shape == 0 ? 0.5 * (1.0 - x0) : sqrt(max(0.0, 1.0 - x0 * x0));
		float r1 = shape == 0 ? 0.5 * (1.0 - x1) : sqrt(max(0.0, 1.0 - x1 * x1));
		crown = min(crown, capsule(vQ, castAt(s0), castAt(s1), r0 * vRadius * 0.95, r1 * vRadius * 0.95));
	}
	float trunk = capsule(vQ, vec2(0.0), castAt(max(lo, 0.05)), 0.12 + vHeight / 90.0, 0.08 + vHeight / 140.0);
	// The penumbra widens with the height the light passes; crowns let some light through.
	float soft = max(vMpp, 0.06 * vRadius + 0.01 * vHeight);
	float pattern = 1.0;
	vec2 c = vQ - castAt(0.95);
	if (shape == 7 || shape == 9) {
		float count = shape == 9 ? 14.0 + floor(rnd(1.0) * 5.0) : 7.0 + floor(rnd(1.0) * 4.0);
		pattern = max(smoothstep(0.35, 0.2, length(c) / vRadius), smoothstep(0.45, 0.75, 0.5 + 0.5 * cos(count * atan(c.y, c.x) + rnd(2.0) * TAU)));
	} else {
		float open = shape == 3 ? 0.6 : shape == 6 ? 0.5 : shape == 1 ? 0.45 : 0.15;
		pattern = mix(1.0, smoothstep(0.2, 0.5, vnoise(vQ * 0.8 + vSeed * 77.0)), open * smoothstep(0.5, 2.0, 1.0 / vMpp));
	}
	float a = max((1.0 - smoothstep(-soft, soft, crown)) * pattern, 1.0 - smoothstep(-vMpp, vMpp, trunk));
	a *= GROW;
	if (a <= 0.002) discard;
	outColour = vec4(0.02, 0.03, 0.06, 1.0) * (0.34 * a * exp(-0.1 * max(0.0, vAway - 1.6)));
}
`;

/** A shell of `rings` around the crown's middle in `sides` steps, with a three-sided trunk under it */
function shell(rings: number[], sides: number) {
	const position = [0, 0, 0];
	const index: number[] = [];
	rings.forEach((r, k) => {
		for (let s = 0; s < sides; s++) {
			const a = ((s + (k % 2) / 2) / sides) * 2 * Math.PI;
			// The corners stand out so the straight sides between them still hold the circle.
			const reach = r > 1 ? r : r / Math.cos(Math.PI / sides);
			position.push(reach * Math.cos(a), reach * Math.sin(a), 0);
			const [here, next] = [1 + k * sides + s, 1 + k * sides + ((s + 1) % sides)];
			if (k === 0) index.push(0, here, next);
			else index.push(here - sides, here, next - sides, next - sides, here, next);
		}
	});
	const foot = position.length / 3;
	for (const end of [1, 2])
		for (let s = 0; s < 3; s++)
			position.push(Math.cos((s * 2 * Math.PI) / 3), Math.sin((s * 2 * Math.PI) / 3), end);
	for (let s = 0; s < 3; s++) {
		const [a, b] = [foot + s, foot + ((s + 1) % 3)];
		index.push(a, b, a + 3, b, b + 3, a + 3);
	}
	return { position, index };
}

/** Crown geometry by level of detail, with the metres a device pixel must cover for it to do: a tent, then rounder. */
const FORMS: [least: number, { position: number[]; index: number[] }][] = [
	[
		0.4,
		{
			position: [0, 0, 0, -1.3, -1.3, 0, 1.3, -1.3, 0, 1.3, 1.3, 0, -1.3, 1.3, 0],
			index: [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1]
		}
	],
	[0.12, shell([0.6, 1, 1.3], 6)],
	[0, shell([0.45, 0.85, 1, 1.3], 8)]
];

/** The trees of a tile. */
export type Trees = ReturnType<typeof treeMeshes>;

/** A tile's trees and their shadows, from plantTrees' output. */
export function treeMeshes(shared: Shared, trees: Float32Array) {
	const buffer = new InstancedInterleavedBuffer(trees, TREE_STRIDE);
	const forms = FORMS.map(([, { position, index }]) => {
		const geometry = new InstancedBufferGeometry();
		geometry.instanceCount = trees.length / TREE_STRIDE;
		geometry.setAttribute('aPosition', new Float32BufferAttribute(position, 3));
		for (const [name, size, offset] of [
			['aTree', 4, 0],
			['aLook', 4, 4],
			['aColour', 4, 8],
			['aGround', 3, 12]
		] as const)
			geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, size, offset));
		geometry.setIndex(index);
		return geometry;
	});
	const uniforms = { ...shared, uCorner: { value: [0, 0] }, uGrown: { value: 0 } };
	const group = new Group();
	const add = (vertexShader: string, fragmentShader: string, order: number, options: object) => {
		const mesh = new Mesh(
			forms[0],
			new RawShaderMaterial({
				glslVersion: GLSL3,
				vertexShader,
				fragmentShader,
				uniforms,
				...options
			})
		);
		mesh.renderOrder = order;
		mesh.frustumCulled = false;
		group.add(mesh);
		return mesh;
	};
	const crown = add(crownVertex, crownFragment, 1, {
		alphaToCoverage: true,
		side: DoubleSide,
		// The alpha is for coverage alone: written to the canvas it would let the page show through.
		blending: CustomBlending,
		blendSrc: OneFactor,
		blendDst: ZeroFactor,
		blendSrcAlpha: ZeroFactor,
		blendDstAlpha: OneFactor
	});
	const shadow = add(shadowVertex, shadowFragment, 3, {
		transparent: true,
		premultipliedAlpha: true,
		depthWrite: false,
		side: DoubleSide
	});
	return {
		group,
		uniforms,
		/** Picks the crowns' geometry for a nearest device pixel of `mpp` metres. */
		level: (mpp: number) => {
			crown.geometry = forms[FORMS.findIndex(([least]) => mpp >= least)];
		},
		destroy: () => {
			for (const g of forms) g.dispose();
			for (const m of [crown, shadow]) m.material.dispose();
		}
	};
}
