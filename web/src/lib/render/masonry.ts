import { airLibrary, lightLibrary } from './space.ts';
import { scanLibrary } from './scans.ts';
import { stoneLibrary } from './rock.ts';

/*
 * Walls, towers and keeps as they are built (RENDER-047): a foot that spreads, a parapet on corbels with merlons on it, a walk or a floor
 * behind it, and on some towers a roof. Of each kind of building (buildings.ts) there is one shape, which its size only stretches;
 * how many merlons it has follows from how long it is.
 */

/** The shapes: a stretch of wall, its outer side to the left of its way; a round tower; a square one. */
export const [STRETCH, ROUND, SQUARE] = [0, 1, 2];

/** Merlons at most on a stretch, a round tower and a side of a square one. */
const MOST = [6, 20, 12];
/** Sides of a round tower. */
const SIDES = 20;

/** What a corner is part of, in aOut.z; from 0 on, the number of its merlon. */
const [BODY, ROOF, TURRET, FLOOR] = [-1, -2, -3, -4];

/**
 * The corners of a shape: aPosition: across the building, -1 to 1, then its share of the height and metres above that;
 * aOut: metres further out, and what it is part of; aNormal.
 */
export const masonry = [STRETCH, ROUND, SQUARE].map((shape) => {
	const [position, out, normal, index]: number[][] = [[], [], [], []];
	type Corner = [x: number, y: number, share: number, up: number, east?: number, south?: number];
	const face = (part: number, normals: number[][], ...corners: Corner[]) => {
		const first = position.length / 4;
		corners.forEach(([x, y, share, up, east = 0, south = 0], k) => {
			position.push(x, y, share, up);
			out.push(east, south, part);
			normal.push(...normals[k % normals.length]);
		});
		for (let k = 2; k < corners.length; k++) index.push(first, first + k - 1, first + k);
	};
	/** Bands of wall from (x, y) to (x2, y2), whose ways out are a and b, through these heights and distances out. */
	const bands = (
		[x, y, x2, y2]: number[],
		a: number[],
		b: number[],
		rows: number[][],
		part = BODY
	) => {
		for (let k = 1; k < rows.length; k++) {
			const [[s, u, d], [s2, u2, d2]] = [rows[k - 1], rows[k]];
			// A band as high as it is wide out leans up or down; all others stand.
			const rise = s === s2 ? u2 - u : 9;
			const lean = (d - d2) / Math.hypot(rise, d - d2);
			const up = rise < 0 ? -1 : 1;
			const tilt = ([e, f]: number[]) => {
				const flat = up * Math.sqrt(1 - lean * lean);
				return [e * flat, f * flat, lean];
			};
			const at = (px: number, py: number, w: number[], s: number, u: number, d: number): Corner => [
				...([px, py, s, u] as [number, number, number, number]),
				...([w[0] * d, w[1] * d] as [number, number])
			];
			face(
				part,
				[tilt(a), tilt(b), tilt(b), tilt(a)],
				at(x, y, a, s, u, d),
				at(x2, y2, b, s, u, d),
				at(x2, y2, b, s2, u2, d2),
				at(x, y, a, s2, u2, d2)
			);
		}
	};
	// From the foot to the floor behind the parapet: share of the height, metres above that, metres out.
	const profile = [
		[0, -3.5, 1.3],
		[0, 2.4, 0],
		[1, -2.9, 0],
		[1, -2.2, 0.35],
		[1, -0.85, 0.35],
		[1, -0.85, -0.15],
		[1, -1.9, -0.15]
	];
	/** The merlons of one side: along it (-1 to 1), out from the wall, up. */
	const merlons = (side: number) => {
		for (let k = 0; k < MOST[shape]; k++) {
			const block = (n: number[], ...corners: number[][]) =>
				face(k, [n], ...corners.map(([x, d, u]): Corner => [x, 0, 1, u, d, side]));
			const [o, i, low] = [0.35, -0.15, -0.85];
			block([0, 1, 0], [-1, o, low], [1, o, low], [1, o, 0], [-1, o, 0]);
			block([0, -1, 0], [-1, i, low], [1, i, low], [1, i, 0], [-1, i, 0]);
			block([0, 0, 1], [-1, o, 0], [1, o, 0], [1, i, 0], [-1, i, 0]);
			for (const s of [-1, 1]) block([s, 0, 0], [s, o, low], [s, i, low], [s, i, 0], [s, o, 0]);
		}
	};
	if (shape === STRETCH) {
		bands([-1, -1, 1, -1], [0, -1], [0, -1], profile);
		face(BODY, [[0, 0, 1]], [-1, -1, 1, -1.9], [1, -1, 1, -1.9], [1, 1, 1, -1.9], [-1, 1, 1, -1.9]);
		bands(
			[1, 1, -1, 1],
			[0, 1],
			[0, 1],
			[
				[0, -3.5, 0],
				[1, -1.9, 0]
			]
		);
		for (const s of [-1, 1])
			face(BODY, [[s, 0, 0]], [s, -1, 0, -3.5], [s, 1, 0, -3.5], [s, 1, 1, -1.9], [s, -1, 1, -1.9]);
		merlons(0);
	} else if (shape === ROUND) {
		for (let k = 0; k < SIDES; k++) {
			const [a, b] = [k, k + 1].map((i) => (2 * Math.PI * i) / SIDES);
			const [from, to] = [a, b].map((t) => [Math.cos(t), Math.sin(t)]);
			bands([...from, ...to], from, to, profile);
			const edge = ([e, s]: number[], up: number, d: number): Corner => [e, s, 1, up, d * e, d * s];
			face(FLOOR, [[0, 0, 1]], [0, 0, 1, -1.9], edge(from, -1.9, -0.1), edge(to, -1.9, -0.1));
			const slope = ([e, s]: number[]) => [0.72 * e, 0.72 * s, 0.69];
			face(
				ROOF,
				[slope(from), slope(from), slope(to)],
				[0, 0, 1, 1],
				edge(from, -1.3, -0.5),
				edge(to, -1.3, -0.5)
			);
		}
		merlons(0);
	} else {
		const corners = [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1]
		];
		corners.forEach(([x, y], side) => {
			const [x2, y2] = corners[(side + 1) % 4];
			const way = [(y2 - y) / 2, (x - x2) / 2];
			// Straight sides meet at their corners, however far out they stand.
			const turned = (rows: number[][], [ax, ay, bx, by]: number[], part: number) => {
				const first = out.length;
				bands([ax, ay, bx, by], way, way, rows, part);
				for (let v = first; v < out.length; v += 3) {
					const d = out[v] * way[0] + out[v + 1] * way[1];
					const p = (v / 3) * 4;
					// Which end of the side it is at, along it.
					const end = Math.sign(
						(position[p] - (ax + bx) / 2) * -way[1] + (position[p + 1] - (ay + by) / 2) * way[0]
					);
					out[v] += -way[1] * end * d;
					out[v + 1] += way[0] * end * d;
				}
			};
			turned(profile, [x, y, x2, y2], BODY);
			merlons(side);
			// A turret on each corner, and the strip of wall that carries it.
			const at = [0.74 * x, 0.74 * y].map((v) => v);
			const box = [
				[at[0] + 0.26 * -1, at[1] + 0.26 * -1],
				[at[0] + 0.26, at[1] - 0.26],
				[at[0] + 0.26, at[1] + 0.26],
				[at[0] - 0.26, at[1] + 0.26]
			];
			for (let k = 0; k < 4; k++) {
				const [[ax, ay], [bx, by]] = [box[k], box[(k + 1) % 4]];
				const w = [Math.sign(by - ay), Math.sign(ax - bx)];
				const first = out.length;
				bands(
					[ax, ay, bx, by],
					w,
					w,
					[
						[0, -3.5, 1.7],
						[0, 3, 0.45],
						[1, 1.7, 0.45],
						[1, 1.9, 0.65],
						[1, 2.2, 0.65]
					],
					TURRET
				);
				for (let v = first; v < out.length; v += 3) {
					const d = out[v] * w[0] + out[v + 1] * w[1];
					const p = (v / 3) * 4;
					const end = Math.sign((position[p] - at[0]) * -w[1] + (position[p + 1] - at[1]) * w[0]);
					out[v] += -w[1] * end * d;
					out[v + 1] += w[0] * end * d;
				}
			}
			face(
				TURRET,
				[[0, 0, 1]],
				...box.map(([bx, by]): Corner => [
					bx,
					by,
					1,
					2.2,
					0.65 * Math.sign(bx - at[0]),
					0.65 * Math.sign(by - at[1])
				])
			);
			// Merlons round its top, five to a side.
			for (let k = 0; k < 25; k++) {
				const cell = [(k % 5) - 2, Math.floor(k / 5) - 2];
				if (Math.max(...cell.map(Math.abs)) < 2) continue;
				const corner = (e: number, s: number, up: number): Corner => {
					const outer = [e, s].map((v, a) => v * cell[a] === 2);
					const [cx, cy] = [e, s].map((v, a) => at[a] + 0.115 * cell[a] + 0.03 * v);
					return [cx, cy, 1, up, outer[0] ? 0.65 * e : 0, outer[1] ? 0.65 * s : 0];
				};
				const [low, top] = [2.2, 3.1];
				face(
					TURRET,
					[[0, 0, 1]],
					...[corner(-1, -1, top), corner(1, -1, top), corner(1, 1, top), corner(-1, 1, top)]
				);
				for (const [e, s] of [
					[1, 0],
					[0, 1],
					[-1, 0],
					[0, -1]
				]) {
					const [a, b] = [
						[e - s, s + e],
						[e + s, s - e]
					];
					face(
						TURRET,
						[[e, s, 0]],
						...[
							corner(a[0], a[1], low),
							corner(b[0], b[1], low),
							corner(b[0], b[1], top),
							corner(a[0], a[1], top)
						]
					);
				}
			}
			face(
				ROOF,
				[[0.6 * way[0], 0.6 * way[1], 0.8]],
				[x, y, 1, -1.5, -0.9 * x, -0.9 * y],
				[x2, y2, 1, -1.5, -0.9 * x2, -0.9 * y2],
				[0.4 * x2, 0, 1, 1],
				[0.4 * x, 0, 1, 1]
			);
		});
		face(FLOOR, [[0, 0, 1]], ...corners.map(([x, y]): Corner => [x, y, 1, -1.9]));
	}
	return { position, out, normal, index };
});

/** Roofs and limewash have the colour of what is dug near by, so a town is known by them from afar: `made` is what they are made of (tiles.ts), and tenths for which of four. */
export const tonesLibrary = /* glsl */ `
float hash(float a) { return fract(sin(a * 127.1 + 3.7) * 43758.5453); }
float toneOf(float made) { return floor(10.0 * fract(made) + 0.5); }
vec3 oneOf(float tone, vec3 a, vec3 b, vec3 c, vec3 d) { return tone < 0.5 ? a : tone < 1.5 ? b : tone < 2.5 ? c : d; }
vec3 limewash(float made) { return oneOf(toneOf(made), vec3(0.9, 0.87, 0.8), vec3(0.85, 0.68, 0.42), vec3(0.8, 0.58, 0.47), vec3(0.68, 0.73, 0.72)); }
// Bricks of one kiln differ by how hot they were fired and what clay went in: from buff over red to brown.
vec3 brick(float look) { float own = hash(look + 0.37); return mix(mix(vec3(0.6, 0.47, 0.35), vec3(0.55, 0.37, 0.28), smoothstep(0.0, 0.45, own)), vec3(0.42, 0.31, 0.26), smoothstep(0.55, 1.0, own)); }
vec3 roofColour(float made, float look) {
	float own = hash(look), tone = toneOf(made);
	int covered = int(made + 0.5);
	return covered == 0 ? mix(oneOf(tone, vec3(0.66, 0.56, 0.35), vec3(0.62, 0.53, 0.35), vec3(0.56, 0.5, 0.38), vec3(0.6, 0.48, 0.32)), vec3(0.45, 0.4, 0.32), own) // greyer with age
		: covered == 1 ? mix(oneOf(tone, vec3(0.7, 0.44, 0.32), vec3(0.55, 0.32, 0.27), vec3(0.76, 0.6, 0.47), vec3(0.62, 0.47, 0.34)), vec3(0.43, 0.36, 0.3), 0.85 * own)
		: covered == 2 ? mix(oneOf(tone, vec3(0.51, 0.56, 0.64), vec3(0.71, 0.7, 0.66), vec3(0.5, 0.59, 0.5), vec3(0.62, 0.51, 0.49)), vec3(0.5, 0.5, 0.48), 0.7 * own)
		: covered == 3 ? mix(oneOf(tone, vec3(0.5, 0.37, 0.25), vec3(0.58, 0.55, 0.5), vec3(0.5, 0.27, 0.21), vec3(0.36, 0.3, 0.26)), vec3(0.47, 0.45, 0.42), 0.8 * own) // silver with age
		: covered == 4 ? mix(vec3(0.37, 0.41, 0.24), vec3(0.48, 0.45, 0.3), own) : vec3(0.7, 0.62, 0.5);
}
`;

/** How walls of stone show, for what has vNormal, vRight and vView: what stands in front of what, how they weather, and how scans lie on them. */
export const stoneworkLibrary = /* glsl */ `
${tonesLibrary}// How much of its height a ruin's wall still has, stone by stone, \`along\` metres on: low here, higher there.
float brokenAt(float along, float look) {
	float block = floor(along / 0.5), at = 0.1 * block + 50.0 * look, k = floor(at);
	return 0.3 + 0.65 * mix(hash(k), hash(k + 1.0), smoothstep(0.0, 1.0, at - k)) + 0.05 * hash(block + look);
}
// Where the look at p on a wall (metres right and up) meets what lies 'deep' metres behind it.
vec2 behind(vec2 p, float deep) { return p - deep * vec2(dot(vView, vRight), vView.z) / max(dot(vView, normalize(vNormal)), 0.3); }
// Rain runs down from the top and leaves streaks; damp and moss climb from the ground, more on the side away from the sun; and there less of the sky is seen.
void weather(inout vec3 c, inout float open, vec2 at, vec3 n, float up, float high, float dry) {
	float worn = texture(uRock, at / vec2(17.0, 19.0), 2.5).b - 0.5, streak = texture(uRock, vec2(at.x / 6.0, at.y / 60.0), 1.0).b - 0.5;
	c *= 1.0 + 0.45 * worn + 0.5 * streak * (0.4 + 0.6 * smoothstep(high - 14.0, high - 2.0, up));
	c = mix(c, c * vec3(0.72, 0.78, 0.55), (1.0 - dry) * clamp(smoothstep(4.5, 0.0, up + 9.0 * worn) * (0.75 - 0.5 * dot(n, SUN)), 0.0, 1.0));
	open = mix(0.5, 1.0, smoothstep(0.0, 6.0, up));
}
// How a roof faces the sun, by its cosine: light that haze scatters reaches around to its far side too, and the more air lies between the more of it
// shows. Without it a town seen from the south is all black slopes and no colour.
float roofed(float facing) { float around = mix(0.2, 0.7, smoothstep(0.3, 3.0, uMpp)); return (facing + around) / (1.0 + around); }
int roofSkin(int covered) { return covered == 0 || covered == 4 ? REED : covered == 1 ? TILES : covered == 5 ? PLASTER : SLATES; }
// Lays a scan ('skin', or -1) over it, snow on that, and light: 'open', the share of the sky it sees, and 'light', what the hills leave of sun and sky.
vec4 laid(vec3 c, vec2 at, vec3 n, int skin, bool level, bool roof, float open, float snow, vec2 light) {
	if (skin >= 0) {
		c *= scanned(at, skin);
		vec3 tilt = reliefOf(at, skin), rise = level ? vec3(vRight.y, -vRight.x, 0.0) : cross(vRight, n);
		n = normalize(n + 1.3 * tilt.x * vRight + 1.3 * tilt.y * rise * (level || rise.z > 0.0 ? 1.0 : -1.0));
		open *= 1.4 * tilt.z; // 0.7 is their mean
	}
	c = mix(c, vec3(0.88, 0.91, 0.95), 0.85 * snow);
	float sky = light.y * open, facing = roof ? roofed(dot(n, SUN)) : dot(n, SUN);
	return vec4(air(shown(lit(c, daylight(facing, n.z, light.x, sky) + vec3(0.13, 0.1, 0.05) * light.x * sky, vec3(0.0))), uMpp), unsunned(facing, n.z, light.x, sky));
}
`;

/** Follows vertexHead of buildings.ts, whose raised() says what stands this year. */
export const masonryVertex = /* glsl */ `
in vec3 aOut;
uniform int uShape;
flat out float vSnow;
flat out vec4 vMade;
flat out vec4 vSize; // length, breadth, height; kind
flat out vec4 vLight; // shares of the sun and the sky; look, and 1 on a roof
flat out int vRuin;
out vec3 vFace; // metres along the face and up from the ground, or on a level along and across it; and to the nearer end of the face
out vec3 vNormal;
out vec3 vRight;
void main() {
	float stands = raised();
	gl_Position = vec4(0.0);
	if (stands == 0.0) return;
	bool wood = made.x < 1.5, broken = ruin > 0 || ruin == -3, keep = size.w > 5.5, merlon = aOut.z > -0.5;
	int part = int(-aOut.z + 0.5);
	vec2 half_ = 0.5 * size.xy;
	if (wood && uShape == ${STRETCH}) half_.y = 0.25;
	if (wood && size.y > 4.0) return; // the way in through a palisade
	// Nothing of these on a palisade or a ruin; turrets on keeps alone, a roof only where there is one.
	if (merlon && (wood || broken || uMpp > 3.0)) return;
	if (!merlon && (part == 2 && (made.y > 4.5 || broken) || part == 3 && (!keep || size.x < 9.0) || part == 4 && broken)) return;
	vec3 at, n = aNormal;
	float run = 0.0;
	if (merlon) {
		vec2 way, out_, foot;
		int side = int(aOut.y + 0.5);
		float long_ = uShape == ${ROUND} ? 6.2832 * half_.x : side % 2 == 0 ? size.x : size.y, count = clamp(floor(long_ / 2.3), 2.0, ${`float[3](${MOST.map((n) => n.toFixed(1)).join(', ')})`}[uShape]);
		if (aOut.z > count - 0.5) return;
		float t = (aOut.z + 0.5 + 0.29 * aPosition.x) / count;
		if (uShape == ${ROUND}) {
			out_ = vec2(cos(6.2832 * t), sin(6.2832 * t));
			foot = out_ * half_.x;
		} else out_ = side == 0 ? vec2(0.0, -1.0) : side == 1 ? vec2(1.0, 0.0) : side == 2 ? vec2(0.0, 1.0) : vec2(-1.0, 0.0);
		way = vec2(-out_.y, out_.x);
		if (uShape != ${ROUND}) foot = out_ * abs(dot(out_, half_)) + way * (t - 0.5) * long_;
		at = vec3(foot + out_ * aOut.x, size.z + aPosition.w);
		n = vec3(n.x * way + n.y * out_, n.z);
		run = t * long_ - (uShape == ${ROUND} ? 0.0 : 0.5 * long_);
	} else {
		bool top = aPosition.z > 0.5;
		// A palisade and a ruin end where their walls do.
		vec2 out_ = top && (wood || broken) || wood ? vec2(0.0) : aOut.xy;
		if (broken && top) out_ = min(abs(aOut.xy), 0.0) * out_;
		at = vec3(aPosition.xy * half_ + out_, aPosition.z * size.z + (top && (wood || broken) ? 0.0 : aPosition.w));
		if (ruin == -3 && top && n.z > 0.95) at.z = max(at.z - 1.4, 0.1); // as high as all its masons are
		if (part == 2 && aPosition.w > 0.5) at.z = size.z - 1.3 + (uShape == ${ROUND} ? 0.95 : 0.5) * size.y;
		run = uShape == ${ROUND} ? atan(aNormal.y, aNormal.x) * half_.x : dot(at.xy, normalize(vec2(-aNormal.y, aNormal.x) + 1e-5));
		if (uShape == ${ROUND} && aPosition.x == 1.0 && aPosition.y < 0.0) run = -run;
	}
	vec2 along = aPlace.zw, across = vec2(-along.y, along.x);
	bool level = n.z > 0.95;
	vFace = vec3(level ? at.xy : vec2(run, at.z), uShape == ${ROUND} || uShape == ${STRETCH} && size.y < 4.0 ? 9.0 : (abs(n.x) > abs(n.y) ? half_.y : half_.x) - abs(run));
	vNormal = vec3(n.x * along + n.y * across, n.z);
	vec2 right = level ? vec2(1.0, 0.0) : normalize(vec2(-n.y, n.x) + 1e-5);
	vRight = vec3(right.x * along + right.y * across, 0.0);
	vSize = vec4(size.xyz, size.w);
	vLight = vec4(aLight.xy, aGround.x, !merlon && part == 2 ? 1.0 : 0.0);
	vMade = made;
	vRuin = ruin;
	vSnow = snowed(aLight.z - uSeason.x * aLight.w, 1000.0);
	gl_Position = place(uCorner + aPlace.xy + at.x * along + at.y * across, aGround.y + uGrown * stands * at.z / uLift);
}
`;

export const masonryFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec3 vFace;
in vec3 vNormal;
in vec3 vRight;
flat in float vSnow;
flat in vec4 vMade;
flat in vec4 vSize;
flat in vec4 vLight;
flat in int vRuin;
out vec4 outColour;
uniform float uMpp;
uniform vec4 uCast;
uniform int uShape;
uniform sampler2D uRock;
${lightLibrary}
${airLibrary}
${stoneLibrary}
${scanLibrary}
${stoneworkLibrary}
// An opening 'wide' and 'high' metres, round at the top, about p's origin: 1 in it.
float opening(vec2 p, float wide, float high) {
	p = vec2(abs(p.x), max(p.y - 0.5 * high + 0.5 * wide, 0.0) + max(-p.y - 0.5 * high, 0.0) * 9.0);
	return 1.0 - smoothstep(-0.5, 0.5, (length(p) - 0.5 * wide) / vMpp);
}
void main() {
	int walls = int(vMade.x + 0.5), covered = int(vMade.y + 0.5);
	float look = vLight.z, pixel = vMpp, up = vFace.y, high = vSize.z;
	bool roof = vLight.w > 0.5, level = !roof && vNormal.z > 0.95, wood = walls < 2, broken = vRuin > 0 || vRuin == -3, keep = vSize.w > 5.5, gate = uShape == ${STRETCH} && vSize.y > 4.0;
	if (vRuin > 0 && (level || up > high * brokenAt(vFace.x, look))) discard;
	if (vRuin == -3 && !level && up > high - 1.4 * hash(floor(vFace.x / 2.6) + look)) discard;
	if (wood && !level && uShape == ${STRETCH} && pixel < 0.6 && up > high - abs(fract(vFace.x / 0.28) - 0.5)) discard;
	// The way in: an arch as high as a loaded cart, which one sees through, and a grating drawn up in it.
	vec2 arch = vec2(vFace.x, up - 2.1), beyond = behind(arch, vSize.y);
	bool way_ = gate && !wood && !broken && !level && opening(arch, 3.4, 4.6) > 0.5, grating = way_ && pixel < 0.25 && arch.y > 1.3 && min(fract(arch.x / 0.4), fract(arch.y / 0.4)) < 0.25;
	if (way_ && !grating) {
		// Where the look meets the street, or comes out behind.
		if (beyond.y < -2.1) beyond = mix(arch, beyond, (arch.y + 2.1) / (arch.y - beyond.y));
		if (uCast.w > 0.0 || dot(vView, vNormal) < 0.0 || opening(beyond, 3.4, 4.6) > 0.5) discard;
	}
	if (uCast.w > 0.0) {
		outColour = vec4(0.0);
		return;
	}
	vec3 n = normalize(vNormal), stone = mix(countryStone(vMade.z, vMade.w), vec3(0.7, 0.63, 0.52), 0.55), c = stone;
	vec2 at = vFace.xy + 11.0 * vec2(hash(look), hash(look + 0.4));
	int skin = wood ? BARK : walls == 3 ? BRICK : walls == 4 ? PLASTER : keep ? ASHLAR : RUBBLE;
	float hole = 0.0, open = 1.0, inner = 1.0;
	vec2 back = level || roof ? vec2(0.0) : behind(vec2(0.0), 0.5);
	if (roof) {
		c = roofColour(vMade.y, look);
		skin = roofSkin(covered);
		at.y /= max(length(n.xy), 0.2);
	} else if (level) {
		skin = COBBLES;
		c = wood ? vec3(0.4, 0.33, 0.25) : walls == 4 ? vec3(0.62, 0.53, 0.4) : 0.86 * stone;
		if (wood) skin = PLANKS;
		// In the shade of the parapet round it.
		if (up == up && !broken) open = 0.8;
	} else {
		if (wood) c = vec3(0.45, 0.36, 0.26) * (1.0 - 0.4 * smoothstep(0.32, 0.5, abs(fract(vFace.x / 0.28) - 0.5)) * smoothstep(0.35, 0.12, pixel));
		else if (walls == 3) c = vec3(0.54, 0.39, 0.31);
		else if (walls == 4) c = mix(vec3(0.66, 0.55, 0.41), vec3(0.72, 0.52, 0.36), vMade.w);
		if (!wood && walls != 4) {
			// Dressed blocks at the corners, long and short in turn, and in the foot.
			if (vFace.z < (fract(up / 1.1) < 0.5 ? 1.1 : 0.65) || up < 1.3) (skin = ASHLAR, c = 1.05 * stone);
			if (!broken && up > high - 2.95 && up < high - 2.15) {
				// Corbels, and the dark between them.
				float gap = smoothstep(0.2, 0.3, abs(fract(vFace.x / 1.1) - 0.5) - 0.02) * smoothstep(0.6, 0.25, pixel);
				c *= mix(0.72, mix(1.05, 0.4, gap), smoothstep(0.6, 0.25, pixel));
			}
		}
		if (!wood && !broken) {
			float body = high - 3.0;
			if (gate) {
				c = mix(c, 1.2 * stone, opening(arch, 4.6, 5.8));
				if (way_) (c = grating ? vec3(0.12, 0.11, 0.1) : 0.3 * stone, hole = 1.0);
			} else if (keep) {
				// Rooms, one over the other, with pairs of windows; the lowest is a cellar.
				float storey = max(body / max(floor(body / 5.5), 1.0), 3.0), bay = 5.2;
				vec2 cell = vec2(floor(vFace.x / bay + 0.5), floor(up / storey)), p = vec2((fract(vFace.x / bay + 0.5) - 0.5) * bay, up - (cell.y + 0.55) * storey);
				float there = step(0.35, hash(cell.x * 3.1 + cell.y * 5.7 + look * 40.0)) * step(1.0, cell.y) * step(up, body) * step(3.4, vFace.z);
				float frame = there * opening(p, 2.3, 2.7);
				hole = there * max(opening(p - vec2(0.45, 0.0), 0.65, 1.7), opening(p + vec2(0.45, 0.0), 0.65, 1.7));
				p += back;
				inner = max(opening(p - vec2(0.45, 0.0), 0.65, 1.7), opening(p + vec2(0.45, 0.0), 0.65, 1.7));
				c = mix(c, 1.22 * stone, 0.8 * frame);
				lamps = hole * inner * step(0.45, hash(cell.x + 9.1 * cell.y + look)) * vec3(1.35, 0.82, 0.32);
			} else {
				// Slits to shoot from.
				vec2 apart = uShape == ${STRETCH} ? vec2(6.5, 99.0) : vec2(4.6, 5.2);
				vec2 cell = floor(vec2(vFace.x / apart.x + 0.5 * mod(floor(up / apart.y), 2.0), up / apart.y));
				vec2 p = vec2((fract(vFace.x / apart.x + 0.5 * mod(cell.y, 2.0)) - 0.5) * apart.x, up - (cell.y + 0.62) * apart.y);
				if (uShape == ${STRETCH}) p.y = up - 0.55 * high;
				hole = 0.8 * step(up, body) * opening(p, 0.34, 1.9) * smoothstep(1.0, 0.3, pixel);
			}
			if (!gate) c = mix(c, mix(0.6 * stone, vec3(0.06, 0.06, 0.07), inner), hole);
		}
		weather(c, open, at, n, up, high, vMade.w);
		// Less of the sky is seen below what stands out.
		open *= (broken ? 1.0 : 1.0 - 0.5 * smoothstep(high - 5.0, high - 2.9, up) * step(up, high - 2.9));
	}
	if (vRuin > 0) c = mix(c * (vRuin == 2 ? 0.5 : 0.85), vec3(0.3, 0.34, 0.2), vRuin == 2 ? 0.0 : 0.35 * hash(floor(vFace.x / 0.5) + 9.0 * floor(up / 0.4)));
	outColour = laid(c, at, n, hole < 0.5 ? skin : -1, level, roof, open, level || roof ? vSnow : 0.0, vLight.xy);
}
`;
