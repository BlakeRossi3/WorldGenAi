import { airLibrary, lightLibrary } from './space.ts';
import { scanLibrary } from './scans.ts';
import { stoneLibrary } from './rock.ts';
import { stoneworkLibrary } from './masonry.ts';

/*
 * Churches as they are built (RENDER-049): bays between buttresses, gables with a door and a round window, towers under spires or
 * domes, and, where a nave rises over its aisles, buttresses that fly to it. Every shape is drawn about the middle of the whole
 * building, which its size only stretches; aBay says which bay, or which end, it is. Openings are cut by the fragment shader.
 */

/** The shapes, after those of masonry.ts: a bay, an end, an apse, a tower, and what holds up a nave between two bays. */
export const [BAY, END, APSE, TOWER, FLYER] = [3, 4, 5, 6, 7];

/** What a corner is part of, in aOut.z. */
const [WALL, TRIM, ROOF, COPING, BUTTRESS, PINNACLE, SPIRE] = [0, 1, 2, 3, 4, 5, 6];

/** Height: of the walls' as a share, from 1 to 2 that of the roof; and metres above that. */
type Height = [level: number, up: number];
/** Metres out from where it stands: west and east, north and south. */
type Reach = [number, number, number, number];

/**
 * The corners of a shape: aPosition: along and across the building, -1 to 1, then its height; aOut: metres further along and
 * across, and what it is part of; aNormal.
 */
export const churches = [BAY, END, APSE, TOWER, FLYER].map((shape) => {
	const [position, out, normal, index]: number[][] = [[], [], [], []];
	let turn = 0;
	const turned = (x: number, y: number) => [
		x * Math.cos(turn) - y * Math.sin(turn),
		x * Math.sin(turn) + y * Math.cos(turn)
	];
	const face = (part: number, [e, s, up]: number[], ...corners: number[][]) => {
		const first = position.length / 4;
		const long = Math.hypot(e, s, up);
		for (const [x, y, level, above, east = 0, south = 0] of corners) {
			position.push(...turned(x, y), level, above);
			out.push(...turned(east, south), part);
			normal.push(...turned(e / long, s / long), up / long);
		}
		for (let k = 2; k < corners.length; k++) index.push(first, first + k - 1, first + k);
	};
	/** A block over a spot or a stretch, from one reach and height to another, and its top. */
	const block = (part: number, xs: number[], ys: number[], rows: [Reach, Height][]) => {
		const corner = ([reach, height]: [Reach, Height], x: number, y: number) => [
			...[xs[x], ys[y], ...height, reach[x], reach[2 + y]]
		];
		for (let k = 1; k < rows.length; k++) {
			const [low, high] = [rows[k - 1], rows[k]];
			const rise = low[1][0] === high[1][0] ? high[1][1] - low[1][1] : 1e3;
			for (const s of [0, 1]) {
				const [lean, side] = [0, 2].map(
					(axis) => (s * 2 - 1) * (low[0][axis + s] - high[0][axis + s])
				);
				face(
					part,
					[(s * 2 - 1) * rise, 0, lean],
					...[0, 1].map((y) => corner(low, s, y)),
					...[1, 0].map((y) => corner(high, s, y))
				);
				face(
					part,
					[0, (s * 2 - 1) * rise, side],
					...[0, 1].map((x) => corner(low, x, s)),
					...[1, 0].map((x) => corner(high, x, s))
				);
			}
		}
		const top = rows[rows.length - 1];
		face(
			part,
			[0, 0, 1],
			corner(top, 0, 0),
			corner(top, 1, 0),
			corner(top, 1, 1),
			corner(top, 0, 1)
		);
	};
	/** A buttress against a wall that faces south, in two stages. */
	const buttress = (x: number, y: number, half = 0.5) =>
		block(
			BUTTRESS,
			[x, x],
			[y, y],
			[
				[
					[-half, half, -0.3, 1.3],
					[0, -3.5]
				],
				[
					[-half, half, -0.3, 1.3],
					[0.5, 0]
				],
				[
					[-half, half, -0.3, 0.75],
					[0.5, 1]
				],
				[
					[-half, half, -0.3, 0.75],
					[0.86, 0]
				],
				[
					[-half, half, -0.3, 0],
					[0.86, 1.2]
				]
			]
		);
	const pinnacle = (x: number, y: number, level: number, half: number, up: number, tip: number) =>
		block(
			PINNACLE,
			[x, x],
			[y, y],
			[
				[
					[-half, half, -half, half],
					[level, -0.6]
				],
				[
					[-half, half, -half, half],
					[level, up]
				],
				[
					[-1.3 * half, 1.3 * half, -1.3 * half, 1.3 * half],
					[level, up]
				],
				[
					[0, 0, 0, 0],
					[level, tip]
				]
			]
		);
	const wall = (half: number, y: number) =>
		face(
			WALL,
			[0, 1, 0],
			[-half, y, 0, -3.5],
			[half, y, 0, -3.5],
			[half, y, 1, 0],
			[-half, y, 1, 0]
		);
	const cornice = (half: number, y: number) =>
		block(
			TRIM,
			[-half, half],
			[y, y],
			[
				[
					[0, 0, -0.1, 0.05],
					[1, -0.75]
				],
				[
					[0, 0, -0.1, 0.4],
					[1, -0.4]
				],
				[
					[0, 0, -0.1, 0.4],
					[1, 0.05]
				]
			]
		);
	const sides = (count: number, draw: () => void) => {
		for (let k = 0; k < count; k++) {
			turn = (2 * Math.PI * k) / count;
			draw();
		}
		turn = 0;
	};
	if (shape === BAY)
		sides(2, () => {
			wall(1, 1);
			cornice(1, 1);
			buttress(-1, 1);
			face(
				ROOF,
				[0, 1, 1],
				[-1, 1, 1, 0.12, 0, 0.55],
				[1, 1, 1, 0.12, 0, 0.55],
				[1, 0, 2, 0.12],
				[-1, 0, 2, 0.12]
			);
		});
	else if (shape === END) {
		// Drawn as the eastern one.
		face(
			WALL,
			[1, 0, 0],
			[1, -1, 0, -3.5],
			[1, 1, 0, -3.5],
			[1, 1, 1, 0],
			[1, 0, 2, 0],
			[1, -1, 1, 0]
		);
		for (const s of [-1, 1]) {
			const [low, high] = [-0.55, 0.35].map((x) => [
				[1, s, 1, 0.6, x, 0.6 * s],
				[1, 0, 2, 0.6, x, 0]
			]);
			face(COPING, [0, s, 1], low[0], high[0], high[1], low[1]);
			for (const [x, side] of [
				[high, 1],
				[low, -1]
			] as const)
				face(
					COPING,
					[side, 0, 0],
					...x,
					[...x[1].slice(0, 3), -0.1, ...x[1].slice(4)],
					[...x[0].slice(0, 3), -0.1, ...x[0].slice(4)]
				);
			pinnacle(1, 0.97 * s, 1, 0.6, 2, 5);
		}
		pinnacle(1, 0, 2, 0.22, 0.9, 2.6);
		turn = -Math.PI / 2;
		for (const s of [-0.94, 0.94]) buttress(s, 1);
		turn = 0;
		buttress(0.985, 1);
		turn = Math.PI;
		buttress(-0.985, 1);
		turn = 0;
	} else if (shape === APSE)
		sides(8, () => {
			const half = Math.tan(Math.PI / 8);
			wall(half, 1);
			cornice(half, 1);
			face(
				ROOF,
				[0, 1, 1],
				[-half, 1, 1, 0.12, -0.25, 0.55],
				[half, 1, 1, 0.12, 0.25, 0.55],
				[0, 0, 2, 0.12]
			);
			turn += Math.PI / 8;
			buttress(0, 1 / Math.cos(Math.PI / 8));
		});
	else if (shape === TOWER) {
		sides(4, () => {
			wall(1, 1);
			for (const [x, y] of [[1, 1]])
				block(
					BUTTRESS,
					[x, x],
					[y, y],
					[
						[
							[-1.5, 0.6, -1.5, 0.6],
							[0, -3.5]
						],
						[
							[-1.5, 0.6, -1.5, 0.6],
							[0.34, 0]
						],
						[
							[-1.5, 0.35, -1.5, 0.35],
							[0.34, 0.7]
						],
						[
							[-1.5, 0.35, -1.5, 0.35],
							[0.66, 0]
						],
						[
							[-1.5, 0.15, -1.5, 0.15],
							[0.66, 0.6]
						],
						[
							[-1.5, 0.15, -1.5, 0.15],
							[1, 0]
						]
					]
				);
			pinnacle(0.93, 0.93, 1, 0.55, 2.6, 6);
		});
		for (const level of [0.34, 0.66])
			block(
				TRIM,
				[-1, 1],
				[-1, 1],
				[
					[
						[0, 0, 0, 0],
						[level, -0.3]
					],
					[
						[-0.25, 0.25, -0.25, 0.25],
						[level, 0]
					],
					[
						[-0.25, 0.25, -0.25, 0.25],
						[level, 0.2]
					],
					[
						[0, 0, 0, 0],
						[level, 0.5]
					]
				]
			);
		block(
			TRIM,
			[-1, 1],
			[-1, 1],
			[
				[
					[0, 0, 0, 0],
					[1, -0.7]
				],
				[
					[-0.4, 0.4, -0.4, 0.4],
					[1, -0.3]
				],
				[
					[-0.4, 0.4, -0.4, 0.4],
					[1, 1.1]
				]
			]
		);
		// A spire of eight sides, or a dome: rings of sixteen, two to a side.
		const [rings, around] = [8, 16];
		for (let s = 0; s < around; s++) {
			const at = (k: number, t: number) => {
				const a = (2 * Math.PI * k) / around;
				return [Math.cos(a), Math.sin(a), 1 + t, 0];
			};
			const middle = (Math.PI / 4) * (Math.floor(s / 2) + 0.5);
			for (let k = 0; k < rings; k++)
				face(
					SPIRE,
					[Math.cos(middle), Math.sin(middle), 0],
					at(s, k / rings),
					at(s + 1, k / rings),
					at(s + 1, (k + 1) / rings),
					at(s, (k + 1) / rings)
				);
		}
		pinnacle(0, 0, 2, 0.16, 0.7, 2.6);
	} else
		sides(2, () => {
			// A pier outside the aisle, and half an arch from it over the roof to where the vault pushes.
			block(
				BUTTRESS,
				[0, 0],
				[2, 2],
				[
					[
						[-0.6, 0.6, -1, 1.4],
						[0, -3.5]
					],
					[
						[-0.6, 0.6, -1, 1.4],
						[0.36, 0]
					],
					[
						[-0.6, 0.6, -1, 0.7],
						[0.36, 1.1]
					],
					[
						[-0.6, 0.6, -1, 0.7],
						[0.62, 0]
					]
				]
			);
			pinnacle(0, 2, 0.62, 0.5, 1.2, 4.6);
			const steps = 6;
			const low = (t: number) => 0.46 + 0.4 * Math.sin((t * Math.PI) / 2);
			const high = (t: number) => 0.6 + 0.33 * t;
			for (let k = 0; k < steps; k++) {
				const [t, u] = [k / steps, (k + 1) / steps];
				for (const [x, side] of [
					[-0.35, -1],
					[0.35, 1]
				])
					face(
						BUTTRESS,
						[side, 0, 0],
						...[
							[t, low(t)],
							[u, low(u)],
							[u, high(u)],
							[t, high(t)]
						].map(([v, z]) => [0, 2 - v, z, 0, x, 0])
					);
				for (const [of, up] of [
					[low, -1],
					[high, 1]
				] as const)
					face(
						BUTTRESS,
						[0, 0.5, up],
						...[
							[t, -0.35],
							[t, 0.35],
							[u, 0.35],
							[u, -0.35]
						].map(([v, x]) => [0, 2 - v, of(v), 0, x, 0])
					);
			}
		});
	return { position, out, normal, index };
});

/** Follows vertexHead of buildings.ts, whose raised() says what stands this year. */
export const churchVertex = /* glsl */ `
in vec3 aOut;
in vec2 aBay; // which bay of how many, or which end, -1 or 1
uniform int uShape;
flat out float vSnow;
flat out vec4 vMade;
flat out vec4 vSize; // half the face's width, the eaves, the ridge, and the length of the building over its breadth
flat out vec4 vLight; // shares of the sun and the sky; look, and 1 on the side a tower's door is in
flat out ivec2 vPart; // and what is left of it
out vec3 vFace; // metres from the middle of the face and up; and along it for the stones
out vec3 vNormal;
out vec3 vRight;
void main() {
	float stands = raised();
	gl_Position = vec4(0.0);
	if (stands == 0.0) return;
	int part = int(aOut.z + 0.5), kind = int(size.w + 0.5);
	bool wood = made.x < 1.5 || made.x > 4.5, broken = ruin > 0 || ruin == -3, dome = made.y > 4.5, nave = size.z > 1.4 * size.y;
	if (broken && (part > 0 && part < 4 || part > 4) || wood && (part > 3 && part < 6) || uShape == ${BAY} && nave && part == ${BUTTRESS} || part == ${PINNACLE} && size.z < 7.0) return;
	vec2 half_ = 0.5 * size.xy;
	// What stands out does so by the size of the building.
	float much = clamp(size.z / 16.0, 0.5, 1.2), top = uShape == ${TOWER} ? (dome ? 0.95 : 4.0) * half_.y : uShape == ${APSE} ? half_.y : broken ? 0.0 : roof(kind).x;
	if (uShape == ${APSE}) half_.x = half_.y *= 1.05;
	vec3 at = vec3(aPosition.xy * half_, min(aPosition.z, 1.0) * size.z + max(aPosition.z - 1.0, 0.0) * top + (aPosition.w < -3.0 ? aPosition.w : aPosition.w * much)), n = aNormal;
	vec2 out_ = aOut.xy * much;
	if (part == ${TRIM} && uShape != ${TOWER} && top == 0.0 && aPosition.w > 0.0) at.z += 0.9; // a parapet round a flat roof
	if (part == ${COPING} || part == ${ROOF}) {
		at.z -= length(out_) * (part == ${COPING} ? abs(aOut.y) / max(length(aOut.xy), 1e-3) : 1.0) * top / half_.y;
		if (n.z > 0.1) n = normalize(vec3(normalize(n.xy) * top, half_.y));
	}
	float middle = 0.0;
	if (uShape == ${BAY} || uShape == ${FLYER}) {
		middle = ((aBay.x + (uShape == ${BAY} ? 0.5 : 0.0)) / aBay.y * 2.0 - 1.0) * half_.x;
		at.x = middle + aPosition.x * half_.x / aBay.y;
	} else if (uShape == ${END}) (at.x *= aBay.x, out_.x *= aBay.x, n.x *= aBay.x);
	if (part == ${SPIRE}) {
		float t = aPosition.z - 1.0, turn = 1.5708 * t;
		// Eight sides for a spire, whose corners stand further out than their middles.
		vec2 radius = 0.94 * half_ * (dome ? cos(turn) : (1.0 - t) * mix(1.0, 0.924, step(0.99, dot(n.xy, aPosition.xy))));
		at = vec3(aPosition.xy * radius, size.z + (dome ? sin(turn) : t) * top);
		n = dome ? vec3(aPosition.xy * cos(turn), sin(turn)) : normalize(vec3(n.xy * top, half_.y));
	}
	at.xy += out_;
	vec2 along = aPlace.zw, across = vec2(-along.y, along.x);
	bool level = n.z > 0.95;
	vec2 right = level ? vec2(1.0, 0.0) : normalize(vec2(-n.y, n.x) + 1e-5);
	float run = level ? at.x : dot(at.xy, right);
	vFace = vec3(run - middle * right.x, level ? at.y : at.z, run);
	vNormal = vec3(n.x * along + n.y * across, n.z);
	vRight = vec3(right.x * along + right.y * across, 0.0);
	vSize = vec4(uShape == ${BAY} ? half_.x / aBay.y : uShape == ${APSE} ? 0.414 * half_.y : uShape == ${END} ? half_.y : half_.x, size.z, size.z + top, nave ? 1.0 : 0.0);
	vLight = vec4(aLight.xy, aGround.x, aNormal.x > 0.5 ? 1.0 : 0.0);
	vPart = ivec2(part, ruin);
	vMade = made;
	vSnow = snowed(aLight.z - uSeason.x * aLight.w, 1000.0);
	gl_Position = place(uCorner + aPlace.xy + at.x * along + at.y * across, aGround.y + uGrown * stands * at.z / uLift);
}
`;

export const churchFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec3 vFace;
in vec3 vNormal;
in vec3 vRight;
flat in float vSnow;
flat in vec4 vMade;
flat in vec4 vSize;
flat in vec4 vLight;
flat in ivec2 vPart;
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
bool pointed;
vec3 stone, c;
int skin;
float hole = 0.0;
// How far p lies outside an opening 'wide' and 'high' metres that stands on its origin, metres.
float arch(vec2 p, float wide, float high) {
	float x = abs(p.x), spring = high - (pointed ? 0.866 : 0.5) * wide, y = p.y - spring;
	float side = y < 0.0 ? x - 0.5 * wide : pointed ? length(vec2(x + 0.5 * wide, y)) - wide : length(vec2(x, y)) - 0.5 * wide;
	return max(side, -p.y);
}
float within(float out_) { return smoothstep(0.5, -0.5, out_ / vMpp); }
float bar(float x, float wide) { return smoothstep(0.5, -0.5, (abs(x) - 0.5 * wide) / vMpp) * smoothstep(3.0 * wide, wide, vMpp); }
vec3 glass(vec2 p) {
	float own = hash(floor(p.x / 0.35) + 17.0 * floor(p.y / 0.5) + vLight.z);
	return mix(vec3(0.09, 0.1, 0.13), own < 0.3 ? vec3(0.32, 0.1, 0.09) : own < 0.65 ? vec3(0.1, 0.17, 0.34) : vec3(0.3, 0.25, 0.1), 0.45);
}
// Cuts it into the wall: dressed stone around it, its sides, and behind them the glass between bars of stone.
void window(vec2 p, float wide, float high) {
	float cut = within(arch(p, wide, high)), deep = 0.35 + 0.12 * wide;
	c = mix(c, 1.14 * stone, 0.9 * within(arch(p + vec2(0.0, 0.25), wide + 0.6, high + 0.55)));
	if (cut <= 0.0) return;
	vec2 q = behind(p, deep);
	float inner = within(arch(q, wide - 0.1, high - 0.05));
	vec3 light = glass(q);
	if (wide > 1.1) {
		// Two lights under a small round one.
		float r = 0.2 * wide, stem = bar(q.x, 0.16) * step(q.y, high - wide), eye = abs(length(q - vec2(0.0, high - 0.72 * wide)) - r);
		float two = min(abs(arch(vec2(abs(q.x) - 0.25 * wide, q.y), 0.5 * wide, high - 0.75 * wide)), eye);
		light = mix(light, 0.85 * stone, max(stem, smoothstep(0.12 + 0.5 * vMpp, 0.06, two) * smoothstep(0.5, 0.2, vMpp)));
	}
	c = mix(c, mix(0.62 * stone, light, inner), cut);
	hole = max(hole, cut);
	lamps += cut * inner * mix(vec3(0.85, 0.48, 0.18), 3.0 * glass(q), 0.35);
}
void portal(vec2 p, float wide) {
	float high = 1.75 * wide;
	c = mix(c, 1.14 * stone, 0.9 * within(arch(p, 1.45 * wide, 1.3 * high)));
	for (float k = 0.0; k < 3.0; k++) {
		// One arch in another, each further in.
		float w = wide * (1.25 - 0.18 * k), cut = within(arch(behind(p, 0.22 * wide * k), w, high * (1.14 - 0.1 * k)));
		c = mix(c, stone * (0.95 - 0.2 * k), cut);
		hole = max(hole, cut);
	}
	vec2 q = behind(p, 0.5 * wide);
	float door = within(arch(q, 0.75 * wide, 0.82 * high));
	c = mix(c, vec3(0.27, 0.19, 0.12) * (1.0 - 0.6 * bar(q.x, 0.12)) * (1.0 - 0.5 * bar(fract(q.y / 0.9) - 0.5, 0.12)), door);
}
// A round window: petals about a small one.
void rose(vec2 p, float r) {
	float cut = within(length(p) - r);
	c = mix(c, 1.14 * stone, 0.9 * within(length(p) - 1.22 * r));
	if (cut <= 0.0) return;
	vec2 q = behind(p, 0.5);
	float far = length(q) / r, turn = atan(q.y, q.x), spoke = abs(sin(6.0 * turn)) * far * r / 6.0, ring = min(abs(far - 0.28), abs(far - 0.72)) * r;
	vec3 light = mix(glass(q), 0.85 * stone, max(smoothstep(0.1 + 0.5 * vMpp, 0.04, spoke) * step(0.28, far), smoothstep(0.14 + 0.5 * vMpp, 0.06, ring)) * smoothstep(0.7, 0.2, vMpp));
	float inner = within(far * r - 0.95 * r);
	c = mix(c, mix(0.62 * stone, light, inner), cut);
	hole = max(hole, cut);
	lamps += cut * inner * mix(vec3(0.85, 0.48, 0.18), 3.0 * glass(q), 0.5);
}
void main() {
	int part = vPart.x, ruin = vPart.y, walls = int(vMade.x + 0.5), covered = int(vMade.y + 0.5);
	float look = vLight.z, up = vFace.y, high = vSize.y, half_ = vSize.x;
	bool roof = part == ${ROOF} || part == ${SPIRE}, level = !roof && vNormal.z > 0.95, wood = walls < 2 || walls > 4, trim = part > 0 && !roof;
	if (ruin > 0 && (level || up > high * brokenAt(vFace.z, look))) discard;
	if (ruin == -3 && !level && up > high - 1.4 * hash(floor(vFace.z / 2.6) + look)) discard;
	if (uCast.w > 0.0) {
		outColour = vec4(0.0);
		return;
	}
	pointed = vMade.w < 0.35 && walls != 4;
	vec3 n = normalize(vNormal);
	vec2 at = vec2(vFace.z, up) + 11.0 * vec2(hash(look), hash(look + 0.4));
	stone = mix(countryStone(vMade.z, vMade.w), vec3(0.76, 0.7, 0.6), 0.5);
	c = stone;
	skin = ASHLAR;
	float open = 1.0;
	if (roof) {
		at.y /= max(length(n.xy), 0.25);
		if (part == ${SPIRE} && covered == 5) (c = vec3(0.8, 0.75, 0.66), skin = PLASTER);
		else if (part == ${SPIRE} && covered == 2) c = 0.94 * stone; // of stone to the tip
		else (c = roofColour(vMade.y, look), skin = roofSkin(covered));
	} else {
		if (wood) (c = mix(vec3(0.46, 0.33, 0.21), vec3(0.5, 0.45, 0.38), hash(look)), skin = PLANKS);
		else if (walls == 3 && !trim) (c = vec3(0.58, 0.36, 0.27), skin = BRICK);
		else if (walls == 4) (c = mix(vec3(0.68, 0.57, 0.43), vec3(0.74, 0.55, 0.39), vMade.w), skin = PLASTER, stone = 1.05 * c);
		else if (trim) c = 1.08 * stone;
		if (part == ${WALL} && ruin != -3) {
			vec2 p = vec2(vFace.x, up);
			float narrow = wood || walls == 4 ? 0.6 : 1.0;
			if (uShape == ${BAY}) {
				float nave = vSize.w;
				window(p - vec2(0.0, mix(0.28, 0.835, nave) * high), narrow * min(0.9 * half_, 0.13 * high + 0.35), mix(0.58, 0.13, nave) * high);
			} else if (uShape == ${APSE}) window(p - vec2(0.0, 0.3 * high), narrow * 0.9 * half_, 0.55 * high);
			else if (uShape == ${END}) {
				bool great = high > 8.0;
				portal(p, great ? min(0.45 * half_, 3.4) : 1.3);
				if (great && walls != 4) rose(p - vec2(0.0, high - 0.1 * half_), 0.42 * half_);
				else window(p - vec2(0.0, 0.8 * high), narrow * 0.25 * half_ + 0.3, 0.45 * high);
			} else {
				float wide = 0.42 * half_;
				if (vLight.w > 0.5) portal(p, clamp(0.5 * half_, 1.2, 3.0));
				window(p - vec2(0.0, 0.42 * high), 0.5 * wide, 0.16 * high);
				vec2 q = vec2(abs(p.x) - 0.32 * half_, up - 0.71 * high), r = behind(q, 0.5);
				float cut = within(arch(q, wide, 0.23 * high)), inner = within(arch(r, wide - 0.1, 0.23 * high));
				// Where the bells hang: boards across it that let their sound out.
				c = mix(c, 1.14 * stone, 0.9 * within(arch(q, wide + 0.6, 0.23 * high + 0.35)));
				c = mix(c, mix(0.62 * stone, vec3(0.12, 0.11, 0.1) + 0.14 * smoothstep(0.5, 0.9, fract(r.y / 0.55)) * smoothstep(0.5, 0.2, vMpp), inner), cut);
				hole = max(hole, cut);
			}
			if (up < 1.1) c = mix(c, 1.05 * stone, 1.0 - hole);
		}
		weather(c, open, at, n, up, high, vMade.w);
		if (part == ${WALL}) open *= 1.0 - 0.4 * smoothstep(high - 3.0, high - 0.7, up) * step(float(uShape), 5.5) * step(up, high);
	}
	if (roof) c *= 0.94 + 0.24 * (texture(uRock, at / vec2(9.0, 23.0)).b - 0.5);
	outColour = laid(c, at, n, hole < 0.5 ? skin : -1, level, roof, open, vSnow * (roof || level ? 1.0 : 0.0), vLight.xy);
	if (ruin > 0) outColour.rgb *= ruin == 2 ? 0.5 : 0.85;
}
`;
