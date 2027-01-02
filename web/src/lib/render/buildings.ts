import {
	Float32BufferAttribute,
	Group,
	InstancedBufferAttribute,
	InstancedBufferGeometry,
	InstancedInterleavedBuffer,
	InterleavedBufferAttribute,
	Mesh,
	Uint16BufferAttribute,
	type Sphere
} from 'three';
import { FAIRS } from '#lib/data/history.ts';
import { BORDER, type TerrainTile } from '#lib/data/tiles.ts';
import { clamp, hash } from './cells.ts';
import { around, inCells, settle } from './cull.ts';
import { material } from './easel.ts';
import { seasonLibrary, swing } from './seasons.ts';
import { airLibrary, lightLibrary, placeLibrary, type Shared } from './space.ts';
import { CASTS } from './sun.ts';
import { builtFrom, pastLibrary } from './past.ts';
import { dryLimit, noise, temperature } from './vegetation.ts';
import {
	APSE,
	BAY,
	churches,
	churchFragment,
	churchVertex,
	END,
	FLYER,
	TOWER
} from './churches.ts';
import {
	masonry,
	masonryFragment,
	masonryVertex,
	ROUND,
	SQUARE,
	STRETCH,
	stoneworkLibrary
} from './masonry.ts';
import { heap, heapFragment, heapVertex } from './heaps.ts';
import { stoneLibrary } from './rock.ts';
import { scanLibrary } from './scans.ts';

/*
 * Houses, churches, walls, castles and bridges (ZOOM-005, D-058): one instance a building, all of one shape: four walls under
 * a roof whose ridge runs along the longer side, and a chimney. Towers' ridges shrink to a point, and walls' and keeps' roofs are flat.
 * The engine says what the walls and roofs are made of (ZOOM-020); it is drawn from where on them a pixel lies. A second pass casts the building's
 * shadow to the south-east, as trees' are (trees.ts).
 */

/** Floats a building in raise's output. */
export const STRIDE = 22;

/** Whether a building is a fence, a garden, a stack of logs or a row of vines: these come last in raise's output, as they are too slight to see from afar. */
/** A shrine, if one stands by a road in the open on this tile (item 86 of SIMULATION.md): a pillar with a niche and a small roof, facing the road. */
function shrine({ road, use, cover }: TerrainTile, size: number, pixel: number, seed: number) {
	if (pixel > 1.5 || hash(seed, 0, 86) % 4) return [];
	for (let k = 1; k < 400; k++) {
		const luck = hash(seed, k, 86) >>> 0;
		const [i, j] = [1 + (luck % (size - 2)), 1 + ((luck >>> 12) % (size - 2))];
		const p = j * size + i;
		const off = (road[p] / 32) * pixel;
		if (off < 1.5 || off > 3 || use[p] > 150 || cover[p]) continue;
		const [e, s] = [road[p + 1] - road[p - 1], road[p + size] - road[p - size]];
		const far = Math.hypot(e, s);
		if (!far) continue;
		return [
			{
				...{ x: (i + 0.5) / size, y: (j + 0.5) / size, way: [e / far, s / far] },
				...{
					width: 0.9,
					depth: 0.9,
					height: 1.9,
					kind: 36,
					look: luck >>> 24,
					walls: 2,
					roof: 1,
					tint: [0, 0] as [number, number]
				}
			}
		];
	}
	return [];
}

/** The kind of a scaffold before a rising wall, and how many metres further out it stands on both sides together. */
const [SCAFFOLD, BOARDS] = [38, 2.4];

const inYard = (kind: number) =>
	kind === 8 || kind === 11 || kind === 28 || kind === 30 || kind === SCAFFOLD;

/**
 * A tile's buildings as the shaders take them, STRIDE floats each: x, y (metres from the tile's corner), the way the longer
 * side runs, its length, the shorter side's, height of the walls, kind, look (0–1), the ground's height (m) and its rise
 * over run east and south, the shares of the sun and the sky its hills leave it, the year's mean temperature and its swing, what
 * the walls and the roof are made of, with a tenth of their tint each, and which stone and how dry the country is (stoneLibrary), and when it stands (past.ts): the rank of its place and how far that must have grown. `east` and `south`: the tile's corner, m.
 */
export function raise(
	tile: TerrainTile,
	size: number,
	pixel: number,
	line: number,
	east: number,
	south: number
): Float32Array<ArrayBuffer> {
	const { buildings, elevation, shadow, sky, rain, use, road, rank } = tile;
	// Kilns, vines and pits leave the lanes between villages free; the trees of orchards grow in vegetation.ts.
	const free = ({ x, y }: { x: number; y: number }) =>
		(road[Math.floor(y * size) * size + Math.floor(x * size)] / 32) * pixel > 3;
	const built = [
		...buildings.filter((b) => b.kind < 25 || (b.kind < 37 && b.kind !== 29 && free(b))),
		...shrine(tile, size, pixel, hash(Math.round(east), Math.round(south), 7)),
		...buildings
			.filter((b) => b.kind === 4 && b.look < 255)
			.map((b) => ({ ...b, kind: SCAFFOLD, depth: b.depth + BOARDS }))
	];
	const out = new Float32Array(built.length * STRIDE);
	const at = (i: number, j: number) => elevation[(j + BORDER) * (size + 2 * BORDER) + i + BORDER];
	// The ground's mosaic (ground.ts) down to a few hundred metres, in the middle of the tile.
	let region = 0;
	for (let i = 0, wave = 60000, strength = 0.9; i < 7; i++, wave *= 0.47, strength *= 0.88) {
		const at = (corner: number) => (corner + (size * pixel) / 2) / wave + i * 7.3;
		region += strength * (noise(at(east), at(south), 200 + i) - 0.5);
	}
	const [homes, yards] = [false, true].map((yard) =>
		built.filter(({ kind }) => inYard(kind) === yard)
	);
	[...homes, ...yards].forEach(
		(
			{ x, y, way: [e, s], width, depth, height, kind, look, walls, roof, tint: [clay, wash] },
			k
		) => {
			const [i, j] = [Math.floor(x * size), Math.floor(y * size)];
			const p = j * size + i;
			const t = temperature(line, at(i, j));
			out.set(
				[
					...[x * size * pixel, y * size * pixel],
					...(width >= depth ? [e, s, width, depth] : [-s, e, depth, width]),
					...[height, kind, look / 255, at(i, j)],
					(at(i + 1, j) - at(i - 1, j)) / (2 * pixel),
					(at(i, j + 1) - at(i, j - 1)) / (2 * pixel),
					...[1 - shadow[p] / 255, sky[p] / 255],
					...[t, swing(line, 16 * rain[p]), walls + 0.1 * wash, roof + 0.1 * clay, region],
					Math.min(Math.max(4 * (0.95 - (16 * rain[p]) / dryLimit(t)), 0), 1),
					// Bridges come with the roads, walls, mills and quarries once there is a town of some size, kilns, vines and feasts sooner; the rest from the middle outwards, not quite in order.
					kind === 7 ? 255 : rank[p],
					kind === 7
						? 0.5
						: kind > 24 && kind < SCAFFOLD
							? 0.4
							: (kind > 3 && kind < 7) || (kind > 14 && !(kind === 18 && look === 255)) // a market's cross comes with its stalls
								? (kind < 6 || kind === SCAFFOLD) && look < 255 // a town's wall goes up stretch after stretch (Landmarks.cs), and soon closes
									? 0.6 + 0.04 * (look / 255)
									: 0.7
								: clamp(0.02 + 0.9 * builtFrom(use[p] / 255, rank[p]) + 0.1 * (look / 255 - 0.5))
				],
				k * STRIDE
			);
		}
	);
	return out;
}

const vertexHead = /* glsl */ `
precision highp float;
precision highp int;
in vec3 aPosition; // along the longer side and across it, -1 to 1; 0 at the foot of the walls, 1 at the eaves, 2 on the ridge; 3 and 4 the foot and top of a chimney
in vec3 aNormal;   // along, across, up; z 1 on a roof
in vec4 aPlace;    // x, y (metres from the tile's corner), the way of the longer side
in vec4 aSize;     // length, breadth, height (m), kind
in vec4 aGround;   // look, height of the ground (m), its rise over run east and south
in vec4 aLight;    // shares of the sun and of the sky; the year's mean temperature and how far winter falls below it, C
in vec2 aSince;    // the rank of its place, and how far that must have grown
in vec4 aMade;     // what the walls are made of, what the roof is; which stone the country has, and how dry it is
uniform vec2 uCorner; // the tile's corner, metres from the point looked at
uniform vec2 uOrigin; // the same as shares of the map
uniform vec2 uBounds; // width and height of the map, metres
uniform float uGrown; // 0 to 1 as they rise out of the ground
uniform float uNight;
uniform float uWalled;
${seasonLibrary}
${placeLibrary}
${pastLibrary}
// This year's building: as it is at its best, or what stood there before (TIME-020); and whether that is so.
vec4 size, made;
bool old = false;
int ruin = 0; // 1 fallen in since people left, 2 burnt, -1 being built, -3 walls of stone as far as they have come, -2 with stones out of ruins near by
// Works them out from the state of the land in 'past', and returns how much of it stands, 0 to 1.
float raised(vec4 past) {
	(size = aSize, made = aMade, old = false);
	if (aSince.x > 255.5) { // of a great work (works.ts), which knows its own years
		ruin = int(aSince.y);
		if (ruin > 0) size.z *= 0.35 + 0.4 * fract(aGround.x * 41.9);
		return 1.0;
	}
	int kind = int(size.w + 0.5), walls = int(made.x + 0.5), covered = int(made.y + 0.5);
	float own = fract(aGround.x * 13.7), craft = 5.0 * past.g;
	if (kind < 2 && aSince.y < 0.32 && camped(aSince.x, past)) {
		size = own < 0.18 ? vec4(1.1, 1.1, 0.12, 23.0) : vec4(4.4, 4.0, 0.12, 21.0); // a fire, or a tent of hides
		return own < 0.75 ? 1.0 : 0.0;
	}
	float stands = smoothstep(aSince.y, aSince.y + 0.04, grown(aSince.x, past));
	if (kind < 2) {
		// Each rebuilds in its own time. Until then daub or logs under thatch, and room between the houses.
		float age = craft + 0.9 * (aGround.x - 0.5);
		if (age >= 4.0) return stands;
		if (kind == 1 && own < 0.75 - 0.15 * age) return 0.0;
		(old = true, size.w = 0.0);
		if (walls == 3 || walls == 2 && age < 3.0) made.x = 0.0;
		if (covered > 0 && covered < 4) made.y = 0.0;
		if (age >= 3.0) size.z = min(size.z, 3.2); // a hall
		else if (walls == 4) size.xyz = min(size.xyz, vec3(6.5, 5.5, 2.4)); // of mud
		else if (own > 0.8 && kind == 0) size.xyz = vec3(1.5 * size.x, 6.0, 1.7); // a longhouse
		else (size = vec4(5.5 + own, 5.5 + own, 1.4, 22.0), made.x = 0.0); // a hut
		return stands;
	}
	if (kind < 4 && aGround.x > 0.999) { // a part of a cathedral, which grows out of the church there was
		float risen = smoothstep(3.9, 4.5, craft);
		size.z *= risen;
		return risen < 0.1 ? 0.0 : stands;
	}
	if (kind == 2 && craft < 4.0) {
		// The ruler's hall, or an old god's.
		size.xyz *= vec3(0.7, 0.8, 0.45);
		made.xy = vec2(walls == 4 ? 4.0 : 1.0, covered == 5 ? 5.0 : 0.0);
		return craft < 3.0 ? 0.0 : stands;
	}
	// The ring about a town, not its castle (Landmarks.cs).
	if (uWalled < 0.5 && (kind == 4 || kind == 5) && aGround.x < 0.999) return 0.0;
	if (kind == ${SCAFFOLD}) {
		if (uWalled < 0.5 || craft < 3.9 || stands == 0.0 || stands > 0.97) return 0.0;
		size.z = max(size.z * stands - 1.0, 0.2); // a metre below where the masons are
		return 1.0;
	}
	if (kind == 4 && craft < 3.9) {
		size.z *= 0.6;
		made.x = walls == 4 ? 4.0 : 1.0; // a palisade
		return craft < 2.6 ? 0.0 : stands;
	}
	if (kind == 32) {
		// Fires at midsummer and midwinter, a pole to dance around in spring, and tables when the harvest is in (TIME-050).
		bool harvest = uSeason.y > 0.5 && uSeason.x < 0.5;
		if (craft < 0.9 || size.y < 1.5 != harvest) return 0.0;
		if (uSeason.y < 0.0) size = vec4(0.24, 0.24, 9.0, 33.0);
		else if (!harvest) size = vec4(vec2((uSeason.x < 0.0 ? 3.4 : 2.4) * (uNight > 0.3 ? 0.65 : 1.0)), 0.3, 32.0);
		return stands;
	}
	if (kind == 34) {
		size.w = 9.0; // the stalls of a fair, up for a few weeks when the harvest is in
		return craft < ${FAIRS.toFixed(1)} || uSeason.x > 0.5 || uSeason.y < 0.5 ? 0.0 : stands;
	}
	if (kind == 25) size.z = max(size.z, 0.12);
	if (kind == 35) (size.w = 12.0, made.x = 10.0);
	if (kind == 31 && size.z < 0.17 || kind == 35) return craft < 1.0 ? 0.0 : stands; // salt pans, and what they give
	if (kind == 36) return craft < 1.8 || own > 0.5 + uHere.w ? 0.0 : stands; // by the roads, more of them near a holy place
	if (kind > 24) return craft < (kind == 31 || kind == 26 && size.x > 3.0 ? 2.8 : kind == 27 ? 0.9 : 1.8) ? 0.0 : stands;
	return kind == 19 || craft < (kind == 15 || kind == 16 ? 4.45 : kind == 3 || kind == 5 || kind == 6 ? 3.9 : kind == 17 ? 3.5 : kind == 9 || kind == 7 || kind == 18 ? 2.8 : 0.9) ? 0.0 : stands;
}
// The same for this year, or what is left of one that stood here (TIME-030).
float raised() {
	vec2 at = uOrigin + aPlace.xy / uBounds;
	vec4 once = texture(uOnce, at), past = texture(uPast, at);
	float stands = raised(past), luck = fract(aGround.x * 41.9);
	if (aSize.w > ${SCAFFOLD - 1}.5 && aSince.x < 255.5 && grown(aSince.x, once) > aSince.y) return 0.0; // a wall that stood before
	if (aSince.x > 255.5 || aSize.w > 6.5 || size.w > 20.5 && size.w < 21.5 || size.w > 22.5) return stands;
	if (stands > 0.0) {
		// Raiders burn some villages and leave others; a city burns house by house.
		if (aSince.x < 1.5 ? luck < min(once.b, 0.8) : luck < 0.85 && fract(aSince.x * 0.618) < once.b) ruin = 2;
	} else {
		// Whoever leaves takes the beams along, and neighbours fetch the stones: few are left standing.
		stands = once.r > 0.0 ? raised(once) : 0.0;
		bool lived = grown(aSince.x, past) > 0.1; // a town that has shrunk: it keeps its walls, and has cleared its empty streets
		if (lived && size.w > 3.5 && size.w < 5.5) return stands;
		if (luck > (made.x > 1.5 && made.x < 3.5 ? 0.25 : 0.08) * (lived ? 0.2 : 1.0)) return 0.0;
		ruin = 1;
	}
	if (ruin == 0 && stands > 0.0 && aSize.w < 1.5 && size.w < 1.5 && fract(aGround.x * 61.7 + floor(uYear / 10.0) * 0.618) < 0.03) ruin = -1;
	if (ruin == 0 && stands > 0.0 && aSize.w < 1.5 && 5.0 * once.g > 3.9 && fract(aGround.x * 23.1) < 0.6 && grown(aSince.x, once) > grown(aSince.x, past) + 0.1) ruin = -2;
	if (ruin == 0 && stands > 0.0 && stands < 0.97 && aSize.w > 3.5 && aSize.w < 6.5) {
		// Masons take years to raise a town's walls; a palisade goes up in a summer.
		if (made.x < 1.5) return step(0.5, stands);
		(size.z = max(size.z * stands, 0.8), ruin = -3);
		return 1.0;
	}
	// Stone outlasts wood and mud.
	if (ruin > 0) size.z = max(0.5, size.z * (made.x > 1.5 && made.x < 3.5 ? 0.35 + 0.4 * luck : ruin == 2 ? 0.6 : 0.12 + 0.2 * luck));
	return stands;
}
// Height of the roof above the eaves, and the length of its ridge as a share of the building's. Thatch must be steep to shed the
// rain, turf flat enough to stay; tiles lie flatter in the south.
vec2 roof(int kind) {
	int covered = int(made.y + 0.5);
	if (ruin > 0 || ruin == -3) return vec2(0.0, 1.0);
	if (kind == 9 || kind == 10) return kind == 9 ? vec2(0.3 * size.y, 1.0) : vec2(0.75 * size.y, 0.0);
	if (kind == 15) return made.x < 1.5 ? vec2(0.55 * size.y, 1.0) : vec2(0.4 * size.y, 0.0);
	if (kind == 25) return vec2(size.z > 0.2 ? 0.17 * size.x : 0.0, size.z > 0.2 ? 0.0 : 1.0);
	if (kind == 27) return vec2(2.8, 1.0);
	if (kind == 36) return vec2(0.75 * size.y, 1.0);
	if (kind == 32 && size.x < 5.0) return vec2((uNight > 0.3 ? 1.8 : 1.15) * size.y, 0.0);
	if (kind > 15 && kind < 19 || kind > 23) return vec2(0.0, 1.0);
	if (kind > 11) return vec2(kind == 21 ? 3.0 : (kind == 13 ? 0.5 : 0.62) * size.y, 0.0);
	if (covered == 5 || kind == 4 || kind > 5) return vec2(0.0, 1.0);
	if (kind == 3 || kind == 5) return vec2((kind == 3 ? 2.4 : 0.8) * size.y, 0.0);
	float pitch = covered == 0 ? (made.x > 5.5 ? 0.8 : 0.6) : covered == 1 ? mix(0.68, 0.32, smoothstep(10.0, 17.0, aLight.z)) : covered == 2 ? 0.6 : covered == 3 ? 0.78 : 0.36;
	return vec2(pitch * size.y, covered == 0 ? 0.8 : 1.0);
}
`;

const vertex = /* glsl */ `${vertexHead}
uniform float uTime;
flat out float vSnow;
flat out vec4 vMade;
out vec2 vFace;        // metres along the face, and up from the ground; on a flat roof along and across it
out vec3 vNormal;      // east, south, up
out vec3 vRight;       // the way vFace.x runs
flat out vec4 vSize;   // the face's length, height of the eaves; kind, look
flat out vec2 vLight;
flat out float vRoof;
flat out int vRuin;
flat out vec4 vLeaves; // of vines: their colour, and the share that has fallen
void main() {
	float stands = raised();
	int kind = int(size.w + 0.5);
	gl_Position = vec4(0.0);
	if (stands == 0.0) return;
	if (kind == 11 && uCast.w == 0.0) size.z = mix(0.6, size.z, smoothstep(0.1, 0.25, uMpp)); // room for what grows there
	vec2 along = aPlace.zw, across = vec2(-along.y, along.x), top = roof(kind), half_ = 0.5 * size.xy;
	vec3 at = vec3(aPosition.xy * half_, aPosition.z < 0.5 ? -3.5 : size.z);
	vec3 n = aNormal;
	vRoof = aNormal.z;
	bool chimney = aPosition.z > 2.5;
	if (chimney) {
		// On the ridge of most warm houses, at one end or the other.
		float own = fract(aGround.x * 57.3);
		at = vec3(0.4 * aPosition.xy + vec2((own - 0.5) * 1.5 * half_.x, 0.0), size.z + (aPosition.z > 3.5 ? top.x + 0.9 : 0.5 * top.x));
		if (ruin == -1 || old || kind > 1 || top.x == 0.0 || made.x > 4.5 || fract(own * 7.7) < 0.25) at = vec3(0.0);
	} else if (aPosition.z > 1.5) {
		if (vRoof > 0.5) at = vec3(aPosition.x * (top.y * half_.x + (top.y < 1.0 || top.x == 0.0 ? 0.0 : 0.35)), 0.0, size.z + top.x);
		else at.z += top.y < 1.0 ? 0.0 : top.x; // the gable
	}
	else if (vRoof > 0.5) at += vec3(0.35 * aPosition.xy, -0.35 * top.x / half_.y) * step(0.01, top.x); // the eaves stand out
	if (vRoof > 0.5 && !chimney) n = normalize(vec3(n.xy * max(top.x, 1e-3), n.x != 0.0 ? half_.x * (1.0 - top.y) + 1e-4 : half_.y));
	if (kind == 14) {
		// A sixteenth of a round hill.
		float t = 0.5 + 0.5 * aPosition.y, turn = aPosition.x * 0.19635;
		n = vec3(cos(turn), sin(turn), 0.0);
		at = n * t * half_.x + vec3(0.0, 0.0, aPosition.z < 0.5 ? -3.5 : size.z * (1.0 - t * t) - 0.2);
		n = normalize(vec3(n.xy * 2.0 * t * size.z, half_.x));
	}
	if (kind == 25 && aPosition.z < 0.5) at.xy *= 1.3;
	if (kind == 26 && vRoof > 0.5) at.xy *= size.x > 3.0 ? 0.85 : 0.6;
	else if (kind == 26 && aPosition.z > 0.5) at.xy *= size.x > 3.0 ? 0.85 : 0.6;
	if (kind == 27 && vRoof < 0.5 || kind == ${SCAFFOLD} && aNormal.x != 0.0) at = vec3(0.0); // nothing but its poles
	if (uCast.w > 0.0 && (kind == 16 || kind == 17 || kind == 24)) return; // they move, and shadows are drawn only now and then
	bool post = kind == 15 && made.x < 1.5, turns = kind == 16 || kind == 17;
	if (kind == 15 && !chimney) {
		// Of stone it narrows towards its cap; of boards it stands on a post, on which it turns to the wind.
		if (!post) at.xy *= aPosition.z < 0.5 ? 1.15 : 0.8;
		else if (aPosition.z < 0.5) at.z = 0.32 * size.z;
	} else if (post) at = vec3(aPosition.xy * (aPosition.z > 3.5 ? 0.35 : 1.3), aPosition.z > 3.5 ? 0.33 * size.z : -2.0);
	vec2 blade = vec2(0.0);
	bool paddle = false;
	if (turns) {
		// All of it turns about an axle: four sails on one sheet, or the two sides of a wheel and eight paddles between them.
		float radius = half_.x, about = uTime * (kind == 16 ? 0.8 : 0.6) + 6.3 * fract(aGround.x * 7.1), high = aPosition.z > 1.0 ? 2.0 * aPosition.z - 3.0 : 2.0 * aPosition.z - 1.0;
		bool face = aNormal.y != 0.0 && vRoof < 0.5;
		paddle = !face;
		if (paddle) about += 0.7854 * (aNormal.x > 0.0 ? 0.0 : aNormal.x < 0.0 ? 2.0 : aNormal.y > 0.0 ? 1.0 : 3.0);
		blade = face ? vec2(aPosition.x, high) * radius : vec2((aNormal.x != 0.0 ? aPosition.y : aPosition.x) * half_.y, high * radius);
		vec2 flat_ = face ? blade : vec2(blade.y, 0.0), spin = vec2(cos(about), sin(about));
		at = vec3(flat_.x * spin.x - flat_.y * spin.y, (face ? aNormal.y * half_.y : blade.x) - (kind == 16 ? 3.6 : 4.2), size.z + flat_.x * spin.y + flat_.y * spin.x);
		n = face ? n : vec3(-spin.y, 0.0, spin.x);
		if (chimney || kind == 16 && (paddle || aNormal.y < 0.0)) at = vec3(0.0);
		vRoof = 0.0;
	}
	if (kind == 24) {
		// The arm of a stone thrower: its long end is hauled down behind it and let go, and a stone flies off to the east.
		float own = fract(aGround.x * 17.3), since = 14.0 * fract(uTime / 14.0 + own), turn = mix(0.65, -1.4, smoothstep(0.0, 0.7, since) * smoothstep(12.0, 4.0, since)), c = cos(turn), s = sin(turn);
		if (chimney) {
			vec2 flight = since < 0.7 || since > 5.2 ? vec2(-8.0 * c, 6.5 - 8.0 * s) : vec2(-1.3 + 38.0 * (since - 0.7), 14.0 + (19.8 - 4.9 * (since - 0.7)) * (since - 0.7));
			at = vec3(flight.x + 0.35 * aPosition.x, 0.35 * aPosition.y, flight.y + 0.7 * (aPosition.z - 3.5) + 0.5);
			if (since > 5.2 && since < 12.0) at = vec3(0.0);
		} else {
			float thick = aPosition.x > 0.0 ? 4.0 : 1.0;
			at = vec3(half_.x * aPosition.x - 2.5, half_.y * thick * aPosition.y, size.z * thick * (aPosition.z < 0.5 ? -0.5 : 0.5));
			at = vec3(at.x * c - at.z * s, at.y, at.x * s + at.z * c + 6.5);
			n = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
		}
	}
	vSize = vec4(aNormal.x != 0.0 ? size.y : size.x, size.z, size.w, aGround.x);
	vFace = kind == 14 ? at.xy : vec2(aNormal.x != 0.0 ? at.y : at.x, at.z);
	if (vRoof > 0.5) {
		if (top.x == 0.0) { vSize.xy = size.xy; vFace = at.xy; }
		else vSize.x = size.z + top.x; // height of the ridge
	}
	if (turns) (vFace = blade, vSize.x = paddle ? 0.0 : half_.x);
	if (chimney) vSize.z = post ? 13.0 : kind == 24 ? 18.0 : 20.0;
	vMade = made;
	vNormal = vec3(n.x * along + n.y * across, n.z);
	vRight = vec3(aNormal.x != 0.0 ? across : along, 0.0);
	vLight = aLight.xy;
	float now = aLight.z - uSeason.x * aLight.w;
	vSnow = snowed(now, 1000.0);
	vLeaves = vec4(turning(vec3(0.36, 0.46, 0.18), now, fract(aGround.x * 7.0)), leafless(now));
	if (aNormal.x * vRoof != 0.0 && top.y == 1.0) at = vec3(0.0); // no hipped end over a gable
	if (kind < 2 && !chimney && uCast.w == 0.0) {
		place(uCorner + aPlace.xy, aGround.y);
		if (dot(vNormal, normalize(vView)) < -0.1) return; // the far side of a house: no need to draw what its near side hides
	}
	if (kind == 11) (vRight = at, vNormal = vec3(along, 0.0), vSize.xy = size.xy); // see grown()
	vRuin = ruin;
	if ((ruin > 0 || ruin == -3) && vRoof > 0.5) at = vec3(0.0); // open to the sky
	vec2 off = at.x * along + at.y * across;
	float ground = aGround.y + (kind == 8 || kind == 11 || kind == 25 || kind == 28 || kind == 30 ? dot(aGround.zw, off) : 0.0); // fences and gardens lie along a slope
	gl_Position = place(uCorner + aPlace.xy + off, ground + uGrown * stands * at.z / uLift);
	// Over the water, itself lifted off its bed (water.ts); nothing of it may reach into the ground, or that would show.
	if (kind == 7) gl_Position = lifted(place(uCorner + aPlace.xy + off, ground + uGrown * stands * max(at.z, 0.0) / uLift), 8.0);
}
`;

const fragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vFace;
in vec3 vNormal;
in vec3 vRight;
flat in vec4 vSize;
flat in vec2 vLight;
flat in float vRoof;
flat in int vRuin;
flat in float vSnow;
flat in vec4 vMade;
flat in vec4 vLeaves;
out vec4 outColour;
uniform float uMpp;
uniform float uTime;
uniform vec3 uDyes[2]; // customs.ts
uniform vec4 uCast;
uniform sampler2D uRock;
${lightLibrary}
${airLibrary}
${stoneLibrary}
${scanLibrary}
const vec3 BOUNCE = vec3(0.13, 0.1, 0.05); // what sunlit streets and walls around throw back
${stoneworkLibrary}
// 1 on lines 'wide' metres across, 'apart' metres from each other; the average where they are too fine to see.
float lines(float x, float apart, float wide, float pixel) {
	float d = abs(fract(x / apart + 0.5) - 0.5) * apart, seen = smoothstep(1.0, 3.0, apart / pixel);
	return mix(wide / apart, 1.0 - smoothstep(0.5 * wide, 0.5 * wide + pixel, d), seen);
}
// What stands at p in a garden 'wide' metres, by its look: how high, m, 0 for bare soil; of what sort it is, and its own number.
vec3 plant(vec2 p, vec2 wide, float look) {
	float bed = floor(p.x / 2.4), x = p.x - 2.4 * bed - 0.3, sort = hash(bed + look), gap = sort < 0.4 ? 0.6 : sort < 0.7 ? 0.3 : 0.45;
	vec2 cell = vec2(x, p.y) / gap, rim = 0.5 * wide - abs(p);
	float own = hash(floor(cell.x) + 57.0 * floor(cell.y) + 9.0 * bed + look);
	if (x < 0.0 || x > 1.8 || min(rim.x, rim.y) < 0.25 || own < 0.07) return vec3(0.0, sort, own);
	vec2 q = (fract(cell) - 0.5 + 0.24 * (vec2(own, fract(own * 17.0)) - 0.5)) / 0.47;
	float r = dot(q, q) * (1.0 + 0.3 * sin(5.0 * atan(q.y, q.x + 1e-4) + 40.0 * own));
	return vec3((sort < 0.4 ? 0.3 : sort < 0.7 ? 0.5 : 0.42) * (0.65 + 0.5 * own) * sqrt(max(0.0, 1.0 - r)) * (sort < 0.4 ? 1.0 : 1.0 - 0.9 * vLeaves.a), sort, own);
}
// Looks into a garden's box, from 'at' on the outside of it, for what the eye meets there: its colour, and which way it faces.
vec3 grown(vec3 at, float look, out vec3 n) {
	vec2 along = vNormal.xy, wide = vSize.xy;
	vec3 way = -vec3(dot(vView.xy, along), dot(vView.xy, vec2(-along.y, along.x)), max(vView.z, 0.05));
	float pace = max(at.z, 0.02) / -way.z / 14.0;
	vec3 here = vec3(0.0);
	for (int k = 0; k < 14; k++) {
		here = plant(at.xy, wide, look);
		if (here.x > at.z) break;
		at += way * pace;
	}
	if (max(abs(at.x) - 0.5 * wide.x, abs(at.y) - 0.5 * wide.y) > 0.0) discard;
	float speck = hash(floor(at.x / 0.07) + 31.0 * floor(at.y / 0.07) + look);
	if (here.x < 0.03) return (n = vec3(0.0, 0.0, 1.0), vec3(0.3, 0.22, 0.15) * (0.8 + 0.4 * speck));
	vec2 d = vec2(plant(at.xy + vec2(0.05, 0.0), wide, look).x, plant(at.xy + vec2(0.0, 0.05), wide, look).x) - here.x;
	d = clamp(-d / 0.05, -1.5, 1.5);
	n = normalize(vec3(d.x * along + d.y * vec2(-along.y, along.x), 1.0));
	vec3 leaf = here.y < 0.2 ? vec3(0.31, 0.39, 0.31) : here.y < 0.4 ? vec3(0.36, 0.41, 0.24) : here.y < 0.7 ? vec3(0.28, 0.36, 0.21) : vec3(0.4, 0.42, 0.25);
	if (here.y > 0.8 && speck > 0.75) leaf = here.y > 0.9 ? vec3(0.72, 0.6, 0.28) : vec3(0.62, 0.32, 0.32); // in flower
	return leaf * (0.75 + 0.3 * here.z + 0.25 * speck) * mix(0.45, 1.1, smoothstep(0.0, 0.3, at.z));
}
void main() {
	int kind = int(vSize.z + 0.5), walls = int(vMade.x + 0.5), roof = int(vMade.y + 0.5);
	float look = vSize.w, own = hash(look), pixel = vMpp;
	// Walls of a ruin end where they broke off.
	if (vRuin > 0 && vFace.y > vSize.y * brokenAt(vFace.x, look)) discard;
	if (vRuin == -3 && vFace.y > vSize.y - 1.4 * hash(floor(vFace.x / 2.6) + look)) discard; // some masons are further than others
	if (vRuin == -1 && pixel < 0.4) {
		// A house being built: a frame of posts and beams, or walls of stone half way up, under bare rafters.
		bool solid = walls > 1 && walls < 5;
		if (vRoof > 0.5 ? lines(vFace.x, 1.0, 0.17, pixel) < 0.5 : solid ? vFace.y > vSize.y * (0.4 + 0.3 * hash(floor(vFace.x / 0.6) + look)) : max(lines(vFace.x - 0.5 * vSize.x, vSize.x / max(1.0, floor(vSize.x / 1.8)), 0.2, pixel), lines(vFace.y, 2.4, 0.2, pixel)) < 0.5) discard;
	}
	vec3 c, stone = mix(countryStone(vMade.z, vMade.w), vec3(0.72, 0.68, 0.6), 0.35), earth = mix(vec3(0.63, 0.53, 0.4), vec3(0.72, 0.58, 0.43), vMade.w) * mix(vec3(0.86, 0.84, 0.84), vec3(1.08, 1.07, 1.04), hash(look + 0.83)); // of a pit of its own
	float sky = 1.0;
	vec3 green = vec3(0.0, 0.0, 1.0); // the way a garden's leaves face
	// What its surface is a scan of, if of any (scans.ts), and where on that this is.
	int skin = -1;
	vec2 at_ = vFace + 7.3 * vec2(own, hash(look + 0.4));
	if (kind == 20) c = walls == 2 ? 0.85 * stone : vec3(0.5, 0.31, 0.24), skin = walls == 2 ? RUBBLE : BRICK; // a chimney
	else if (kind == 23) {
		// Logs, and what glows between them.
		float glow = 0.5 + 0.5 * hash(floor(vFace.x / 0.12) + 9.0 * floor(vFace.y / 0.12) + floor(6.0 * uTime));
		c = mix(vec3(0.16, 0.11, 0.08), vec3(1.0, 0.55, 0.16), 0.75 * glow);
		lamps = glow * vec3(1.6, 0.8, 0.25);
	} else if (kind == 21) c = mix(vec3(0.6, 0.47, 0.33), vec3(0.42, 0.31, 0.22), own) * (1.0 - 0.3 * lines(vFace.x, 1.1, 0.07, pixel)); // hides sewn together
	else if (kind == 24) c = vec3(0.36, 0.27, 0.18);
	else if (kind == 8) {
		// Dry stone, mud, or pales on rails.
		skin = walls == 2 ? FIELDSTONE : walls == 4 ? PLASTER : PLANKS;
		c = walls == 2 ? stone : walls == 4 ? earth : mix(vec3(0.44, 0.35, 0.25), vec3(0.5, 0.46, 0.4), own);
		if (walls == 2 && vSize.y > 1.0 || vRoof > 0.5 && min(vSize.x, vSize.y) > 5.0) {
			// The terraces of a great work: dressed blocks, stained where the rain runs down, with grass in the joints.
			vec4 worn = texture(uRock, vRoof > 0.5 ? vFace / 17.0 : vec2(vFace.x / 9.0, vFace.y / 23.0) + own);
			skin = vRoof > 0.5 ? COBBLES : ASHLAR;
			c = stone * (vRoof > 0.5 ? 1.08 : 1.0) * (0.75 + 0.5 * worn.b);
			c = mix(c, vec3(0.36, 0.38, 0.22), 0.55 * smoothstep(0.55, 0.75, worn.b) * (1.0 - vMade.w));
		}
		if (walls == 0 && vRoof < 0.5 && pixel < 0.12 && lines(vFace.x, 0.22, 0.13, pixel) + lines(vFace.y + 0.1, 0.55, 0.09, pixel) < 0.5) discard;
	} else if (kind == 9) {
		// An awning over a counter heaped with baskets: bare sailcloth, or cloth striped or dyed all over, bleached and stained.
		vec3 dye = own < 0.35 ? uDyes[0] : own < 0.6 ? uDyes[1] : own < 0.8 ? vec3(0.66, 0.5, 0.2) : vec3(0.3, 0.42, 0.26);
		float sort = hash(look + 0.3), wide = 0.3 + 0.5 * hash(look + 0.6);
		vec3 cloth = mix(vec3(0.78, 0.73, 0.62), vec3(0.6, 0.53, 0.42), hash(look + 0.9)), basket = vec3(floor(vFace.x / 0.45), fract(vFace.x / 0.45) - 0.5, vFace.y);
		c = vRoof > 0.5 ? mix(cloth, mix(dye, cloth, 0.25), sort < 0.45 ? 0.0 : sort < 0.6 ? 1.0 : lines(vFace.x, 2.0 * wide, wide, pixel)) * (0.8 + 0.35 * texture(uRock, vFace / vec2(9.0, 23.0) + own).b) : vec3(0.42, 0.32, 0.22);
		if (vRoof < 0.5) skin = PLANKS;
		if (vRoof < 0.5 && basket.z > 0.72 && basket.z < 0.9 + 0.1 * (1.0 - 4.0 * basket.y * basket.y)) {
			float of_ = hash(basket.x + 31.0 * look), row = floor(vFace.y / 0.075);
			vec2 fruit = vec2(vFace.x / 0.09 + 0.5 * row, vFace.y / 0.075), round_ = fract(fruit) - 0.5;
			skin = -1;
			c = of_ < 0.25 ? vec3(0.5, 0.14, 0.08) : of_ < 0.45 ? vec3(0.62, 0.48, 0.2) : of_ < 0.65 ? vec3(0.34, 0.42, 0.16) : of_ < 0.8 ? vec3(0.7, 0.62, 0.48) : vec3(0.36, 0.25, 0.3);
			c *= (0.85 + 0.3 * hash(floor(fruit.x) + 7.0 * row)) * mix(0.75, 1.15 - 2.4 * dot(round_, round_), smoothstep(0.1, 0.02, pixel)) * (abs(basket.y) > 0.46 ? 0.4 : 1.0);
		} else if (vRoof < 0.5 && vFace.y > 0.9 && abs(vFace.x) < 0.5 * vSize.x - 0.12) discard;
	} else if (kind == 14) {
		// Turf over earth.
		float tuft = hash(floor(vFace.x / 0.4) + 7.0 * floor(vFace.y / 0.4));
		c = mix(vec3(0.35, 0.39, 0.19), vec3(0.62, 0.56, 0.36), vMade.w) * (0.8 + 0.4 * mix(0.5, tuft, smoothstep(0.5, 0.15, pixel)));
	} else if (kind == 16) {
		// Four arms, each with a cloth on laths to one side.
		vec2 p = abs(vFace.x) > abs(vFace.y) ? vec2(abs(vFace.x), sign(vFace.x) * vFace.y) : vec2(abs(vFace.y), -sign(vFace.y) * vFace.x);
		bool cloth = p.x > 0.24 * vSize.x && p.y > 0.0 && p.y < 0.2 * vSize.x;
		if (!cloth && (abs(p.y) > max(0.13, 0.6 * pixel) || p.x > vSize.x)) discard;
		c = cloth ? mix(vec3(0.86, 0.81, 0.7), vec3(0.72, 0.6, 0.46), step(0.7, own)) * (1.0 - 0.45 * max(lines(p.x, 0.75, 0.09, pixel), lines(p.y, 0.5, 0.08, pixel))) : vec3(0.3, 0.23, 0.16);
	} else if (kind == 17) {
		// Rim, spokes and axle; or a paddle, wet at its end.
		float r = length(vFace);
		if (vSize.x > 0.0) {
			vec2 p = abs(vFace), q = abs(vec2(vFace.x + vFace.y, vFace.x - vFace.y)) * 0.707;
			if (r > vSize.x || r < 0.78 * vSize.x && min(min(p.x, p.y), min(q.x, q.y)) > 0.09 && r > 0.28) discard;
		} else if (abs(vFace.y) < 1.4 && abs(vFace.y) > 0.16) discard;
		c = mix(vec3(0.34, 0.26, 0.18), vec3(0.2, 0.19, 0.13), smoothstep(1.2, 2.2, r));
	} else if (kind == 25) {
		// Turf and earth over the smouldering wood, scorched where the smoke gets out; or the black ring it leaves.
		float speck = hash(floor(vFace.x / 0.16) + 7.0 * floor(vFace.y / 0.13) + look), sod = hash(floor(vFace.x / 0.6) + 5.0 * floor(vFace.y / 0.5 + 0.3 * vFace.x) + look);
		if (vRoof > 0.5 ? vNormal.z > 0.99 : vSize.y < 0.2) {
			if (vRoof < 0.5 || length(vFace) > vSize.x * (0.42 + 0.08 * speck)) discard;
			c = vec3(0.1, 0.09, 0.08) * (0.8 + 0.6 * speck);
		} else c = mix(vec3(0.27, 0.23, 0.17), vec3(0.33, 0.34, 0.2), 0.6 * sod) * (0.75 + 0.5 * mix(0.5, speck, smoothstep(0.16, 0.06, pixel))) * mix(0.5, 1.0, smoothstep(0.1, 0.9, vFace.y));
	} else if (kind == 26) {
		// Clay, or courses of brick, scorched towards the top; fire in its mouth.
		bool kiln = vSize.x > 3.0;
		skin = kiln ? BRICK : PLASTER;
		c = kiln ? vec3(0.55, 0.33, 0.24) : mix(vec3(0.6, 0.42, 0.29), vec3(0.42, 0.31, 0.25), own);
		c *= 1.0 - 0.5 * smoothstep(0.5, 1.0, vFace.y / vSize.y) * step(vRoof, 0.5);
		bool mouth = vRoof > 0.5 ? length(vFace) < (kiln ? 1.1 : 0.3) : length(vFace / (kiln ? vec2(0.55, 1.1) : vec2(0.24, 0.45))) < 1.0;
		if (mouth) (c = mix(vec3(0.2, 0.08, 0.04), vec3(1.0, 0.5, 0.15), 0.6 + 0.3 * sin(9.0 * uTime + 40.0 * look)), lamps = vec3(1.7, 0.75, 0.2));
	} else if (kind == 27) {
		// Poles on trestles, and split fish hung over them by the tail.
		float along = vFace.x, up = vFace.y - 0.3, rail = lines(up, 0.62, 0.08, pixel), leg = lines(along, 2.4, 0.11, pixel);
		float slot = floor(along / 0.17), drop = fract(up / 0.62 + 0.5);
		bool fish = hash(slot + 31.0 * floor(up / 0.62 + 0.5) + look) > 0.18 && up > 0.5 && drop > 0.12 + 0.2 * hash(slot) && (pixel > 0.12 || abs(fract(along / 0.17) - 0.5) < 0.36);
		if (pixel < 0.35 && !fish && max(rail, leg) < 0.5) discard;
		c = fish ? mix(vec3(0.72, 0.68, 0.58), vec3(0.55, 0.5, 0.42), hash(slot + 5.0)) : vec3(0.42, 0.36, 0.29);
	} else if (kind == ${SCAFFOLD}) {
		// Poles tied together, and boards for the masons to stand on.
		bool board = vRoof > 0.5 || lines(vSize.y - vFace.y, 1.9, 0.16, pixel) > 0.5;
		if (!board && lines(vFace.x, 2.3, 0.13, pixel) < 0.5) discard;
		c = mix(vec3(0.5, 0.4, 0.28), vec3(0.62, 0.52, 0.38), hash(floor((vRoof > 0.5 ? vFace.y / 0.3 : vFace.x / 2.3) + 0.5) + look)) * (board ? 0.85 : 1.0);
		if (vRoof > 0.5) skin = PLANKS;
	} else if (kind == 28) {
		// Cut ends in the sides, bark on top.
		vec2 q = vec2(vFace.x / 0.21 + 0.5 * mod(floor(vFace.y / 0.18), 2.0), vFace.y / 0.18), in_ = fract(q) - 0.5;
		float n = hash(floor(q.x) + 17.0 * floor(q.y) + look), seen = smoothstep(0.16, 0.06, pixel);
		c = vRoof > 0.5 ? mix(vec3(0.33, 0.26, 0.19), vec3(0.45, 0.37, 0.28), mix(0.5, hash(floor(vFace.x / 0.19) + look), smoothstep(0.19, 0.07, pixel))) : mix(vec3(0.5, 0.39, 0.27), mix(vec3(0.7, 0.55, 0.37), vec3(0.55, 0.42, 0.28), n) * (dot(in_, in_) < 0.2 ? 1.0 : 0.3), seen);
	} else if (kind == 30) {
		// Leaves on stakes, bunches among them; in winter the bare stocks.
		vec2 q = vFace / 0.28;
		float n = hash(floor(q.x) + 13.0 * floor(q.y) + look * 91.0), seen = smoothstep(0.3, 0.1, pixel);
		bool stake = abs(fract(vFace.x / 1.3) - 0.5) < 0.04;
		if (vFace.y > 0.0 && !stake && n < seen * max(vLeaves.a * 0.85, vFace.y < 0.35 ? 0.75 : 0.22)) discard;
		c = stake || vLeaves.a > 0.6 ? vec3(0.36, 0.28, 0.2) : vLeaves.rgb * mix(1.0, 0.7 + 0.6 * n, seen);
	} else if (kind == 31) {
		// Muddy water in a hole in the clay.
		float r = length(vFace / (0.5 * vSize.xy)) + 0.07 * sin(2.0 * atan(vFace.y, vFace.x) + 30.0 * look) + 0.05 * sin(3.0 * atan(vFace.y, vFace.x) + 70.0 * look);
		bool pan = abs(vSize.x - 14.0) < 0.1;
		vec2 rim = 0.5 * vSize.xy - abs(vFace);
		if (vRoof < 0.5 || !pan && r > 0.98) discard;
		// A pan for salt: the sun dries the sea up, and leaves a white crust.
		c = pan ? mix(vec3(0.6, 0.5, 0.38), mix(vec3(0.42, 0.55, 0.56), mix(vec3(0.68, 0.58, 0.53), vec3(0.86, 0.85, 0.82), step(0.7, own)), step(0.35, own)), smoothstep(0.4, 0.7, min(rim.x, rim.y)))
			: mix(vec3(0.42, 0.44, 0.38), vec3(0.6, 0.45, 0.31), smoothstep(0.72, 0.8, r));
	} else if (kind == 32 && vSize.x < 5.0) {
		// Branches leant together; at night the flames.
		float streak = hash(floor(vFace.x / 0.14) + look), up = vFace.y / vSize.x;
		c = mix(vec3(0.24, 0.18, 0.12), vec3(0.46, 0.37, 0.26), streak);
		if (uNight > 0.3) {
			float lick = hash(floor(vFace.x / 0.22 + sin(5.0 * uTime + 3.0 * vFace.y)) + floor(7.0 * uTime));
			if (up > 0.2 + 0.9 * lick * lick) discard;
			c = mix(vec3(1.0, 0.8, 0.35), vec3(0.95, 0.35, 0.08), up);
			lamps = mix(vec3(2.6, 1.7, 0.6), vec3(1.6, 0.5, 0.1), up);
		}
	} else if (kind == 32) {
		// A board on trestles, laid with bread, bowls and jugs.
		if (vRoof < 0.5 && vFace.y < vSize.y - 0.1 && abs(fract(vFace.x / 2.2) - 0.5) > 0.05) discard;
		vec2 q = vFace / 0.36, in_ = fract(q) - 0.5;
		float n = hash(floor(q.x) + 11.0 * floor(q.y) + look);
		c = vRoof > 0.5 ? n > 0.45 && dot(in_, in_) < 0.12 ? mix(vec3(0.7, 0.5, 0.28), vec3(0.45, 0.25, 0.18), step(0.8, n)) : vec3(0.82, 0.78, 0.68) : vec3(0.42, 0.32, 0.22);
	} else if (kind == 33) {
		c = fract(vFace.y / 0.9 + vFace.x) < 0.5 ? vec3(0.62, 0.2, 0.16) : vec3(0.85, 0.81, 0.7); // ribbons wound around the pole
		if (vFace.y > vSize.y - 0.8) c = vec3(0.3, 0.45, 0.2);
	} else if (kind == 18) {
		c = 1.12 * stone * (0.88 + 0.24 * own), skin = ASHLAR;
	} else if (kind == 13 && vRoof < 0.5) {
		// Posts around a dark hole, or on the kerb of a well.
		if (vFace.y > 0.9 && abs(vFace.x) < 0.5 * vSize.x - 0.3) discard;
		bool kerb = vSize.x < 3.0 && vFace.y < 0.9;
		c = vFace.y > 0.9 ? vec3(0.4, 0.31, 0.22) : kerb ? stone : vec3(0.16, 0.13, 0.11);
		skin = kerb ? FIELDSTONE : PLANKS;
	} else if (kind == 10) c = mix(vec3(0.72, 0.6, 0.34), vec3(0.58, 0.5, 0.32), own) * (0.9 + 0.2 * hash(floor(vFace.x / 0.3) + 5.0 * floor(vFace.y / 0.25)));
	else if (kind == 11) {
		// Beds of greens in rows, each of its own kind; from afar their mean.
		if (pixel < 0.25 && uCast.w == 0.0) c = grown(vRight, look, green);
		else c = mix(vec3(0.33, 0.25, 0.17), mix(vec3(0.24, 0.34, 0.15), vec3(0.36, 0.4, 0.2), hash(floor(vRight.x / 2.4) + look)), 0.6);
	} else if (vRoof > 0.5) {
		bool level = vNormal.z > 0.99;
		if (level) {
			// Trodden mud or flagstones behind a parapet, with a hatch to climb out of.
			vec2 in_ = 0.5 * vSize.xy - abs(vFace);
			skin = kind < 3 ? PLASTER : walls == 1 ? PLANKS : COBBLES;
			c = (kind < 3 ? mix(earth * mix(vec3(0.82, 0.8, 0.8), vec3(1.05, 0.98, 0.9), hash(look + 0.2)), limewash(vMade.x), hash(look + 0.7) < (vMade.x > 4.05 ? 0.5 : 0.25) ? 0.75 : 0.3 * own) : walls == 1 ? vec3(0.42, 0.35, 0.27) : 0.95 * stone) * (0.94 + 0.08 * own);
			if (kind < 3) {
				c *= mix(1.15, 0.85, smoothstep(0.35 - 0.5 * pixel, 0.35 + 0.5 * pixel, min(in_.x, in_.y)));
				vec2 hatch = abs(vFace - 0.25 * vSize.xy * vec2(own - 0.5, 0.6));
				c *= 0.4 + 0.6 * smoothstep(0.55 - 0.5 * pixel, 0.55 + 0.5 * pixel, max(hatch.x, hatch.y));
				// What people spread out up there: a rug, washing, fruit and grain to dry.
				vec2 spread = abs(vFace + 0.25 * vSize.xy * vec2(0.6, own)) - vec2(0.9 + 0.7 * own, 0.7);
				float what = hash(look + 0.31);
				vec3 thing = what < 0.1 ? uDyes[0] : what < 0.17 ? uDyes[1] : what < 0.24 ? vec3(0.78, 0.6, 0.3) : vec3(0.85, 0.82, 0.75);
				if (what < 0.32) c = mix(c, thing * (what < 0.17 ? 1.0 - 0.3 * lines(vFace.x, 0.5, 0.12, pixel) : 1.0), smoothstep(0.5 * pixel, -0.5 * pixel, max(spread.x, spread.y)));
			}
		} else {
			c = roof == 0 ? (walls == 6 ? mix(vec3(0.55, 0.45, 0.29), vec3(0.4, 0.34, 0.25), own) : mix(vec3(0.62, 0.53, 0.35), vec3(0.45, 0.4, 0.32), own)) // greyer with age
				: roof == 1 ? mix(roofColour(vMade.y, look), vec3(0.7, 0.5, 0.36), 0.35 * smoothstep(0.9, 1.4, vNormal.z / length(vNormal.xy)))
				: roof == 2 ? mix(roofColour(vMade.y, look), mix(stone, vec3(0.57, 0.53, 0.4), 0.5 * fract(7.0 * own)), 0.6 * own) // some yellow with lichen
				: roofColour(vMade.y, look);
			skin = roof == 0 || roof == 4 ? REED : roof == 1 ? TILES : SLATES;
			at_.y = at_.y / max(length(vNormal.xy), 0.2); // up the slope, not up
			c *= 1.0 - 0.18 * smoothstep(0.3 + pixel, 0.3, vSize.x - vFace.y) + 0.12 * smoothstep(1.4, 0.4, vSize.x - vFace.y); // the ridge, bleached beside its cap
		}
	} else {
		bool home = kind < 2;
		float up = vFace.y, storey = walls == 5 ? 2.1 : 2.7, foot = home ? 0.6 : 0.0;
		vec2 at = vec2(vFace.x - 0.5 * vSize.x, up);
		float bay = vSize.x / max(1.0, floor(vSize.x / (walls == 0 || walls == 6 ? 1.7 : walls == 4 ? 3.0 : 2.3)));
		// Over a foot of brick or stone many build in timber: it is lighter and cheaper.
		if (kind == 1 && (walls == 2 || walls == 3) && up > storey && hash(look + 0.15) < 0.4) walls = 0;
		if (walls == 0) {
			// Limewash between timbers.
			float timber = max(lines(at.x, bay, 0.18, pixel), lines(up, storey, 0.22, pixel)) * step(0.3, hash(look + 0.1));
			c = kind == 0 ? mix(vec3(0.83, 0.78, 0.66), vec3(0.66, 0.57, 0.44), hash(look + 0.7)) : mix(vec3(0.83, 0.78, 0.66), limewash(vMade.x), min(1.0, 1.5 * hash(look + 0.7)));
			c = mix(c, mix(vec3(0.27, 0.2, 0.14), vec3(0.45, 0.38, 0.3), hash(look + 0.22)), (kind == 1 ? 0.85 : 0.4) * timber); // tarred, or silver with age
			skin = timber > 0.5 ? PLANKS : PLASTER;
		} else if (walls == 1) {
			// Logs lie one on the other; those of a palisade stand.
			float along = kind == 4 || kind == 15 ? at.x : up;
			c = mix(vec3(0.46, 0.33, 0.21), vec3(0.5, 0.45, 0.38), own) * (1.0 - 0.45 * lines(along + 0.14, 0.28, 0.07, pixel));
			c *= 0.93 + 0.14 * hash(floor(along / 0.28) + look) * smoothstep(0.35, 0.15, pixel);
			skin = PLANKS;
		} else if (walls == 2) (c = stone * mix(vec3(0.9), vec3(1.16, 1.12, 1.04), hash(look + 0.7)), skin = !home ? ASHLAR : vMade.z > 0.0 ? FIELDSTONE : RUBBLE);
		else if (walls == 3) {
			// Many limewash their bricks; where it has worn thin they show through.
			c = brick(home ? look : 0.1);
			if (home) c = mix(c, limewash(vMade.x), step(hash(look + 0.7), 0.35) * (0.6 + 0.3 * own));
			skin = BRICK;
			if (lines(up, home ? storey : 4.0, 0.25, pixel) > 0.5) c *= 1.12; // a course set on edge
		} else if (walls == 4) {
			skin = PLASTER;
			c = mix(earth, limewash(vMade.x), kind > 1 ? 0.0 : hash(look + 0.7) < (vMade.x > 4.05 ? 0.6 : 0.35) ? 0.85 : 0.3 * own) * (0.95 + 0.1 * hash(look + 0.4));
			c *= 1.0 - 0.12 * smoothstep(1.2, 0.0, up); // splashed by the rain
			if (roof == 5) c = mix(c, vec3(0.3, 0.22, 0.15), lines(at.x, 0.9, 0.2, pixel) * step(abs(up - vSize.y + 0.55), 0.1)); // ends of the beams
		} else if (walls == 5) (c = mix(vec3(0.36, 0.36, 0.22), vec3(0.4, 0.33, 0.23), own) * (1.0 - 0.3 * lines(up, 0.24, 0.05, pixel)), skin = REED);
		else {
			c = mix(vec3(0.62, 0.5, 0.32), vec3(0.45, 0.35, 0.25), own) * (1.0 - 0.25 * lines(at.x, 0.3, 0.05, pixel));
			c = mix(c, vec3(0.3, 0.22, 0.15), 0.7 * lines(at.x, bay, 0.16, pixel));
			skin = PLANKS;
			if (up < 1.1) { // stilts
				if (pixel < 0.5 && lines(at.x, bay, 0.3, pixel) < 0.4) discard;
				c = vec3(0.26, 0.2, 0.14);
			}
			foot = 1.1;
		}
		if (home) {
			// Doors and windows, small in thick walls and in the cold.
			vec2 half_ = walls == 0 || walls == 3 ? vec2(0.4, 0.55) : walls == 5 ? vec2(0.3, 0.3) : vec2(0.32, 0.42);
			vec2 cell = vec2(at.x / bay, (up - (walls == 6 ? 1.1 : 0.0)) / storey), in_ = abs(fract(cell) - 0.5) * vec2(bay, storey);
			float window = step(kind == 0 ? 0.7 : 0.45, hash(floor(cell.x) * 3.1 + floor(cell.y) * 5.7 + look * 40.0)) * step((floor(cell.y) + 0.9) * storey, vSize.y) * step(foot, up); // none in half a storey
			float seen = smoothstep(1.2, 0.5, pixel);
			if (walls == 2 || walls == 3) c = mix(c, vec3(0.74, 0.7, 0.62), 0.6 * window * seen * step(in_.x, half_.x + 0.16) * step(in_.y, half_.y + 0.16)); // dressed stone around them
			// One of the cells at the foot has the door; in town some are shops, open to the street under a shutter.
			float cells_ = max(1.0, floor(vSize.x / bay + 0.5)), door = step(abs(floor(at.x / bay + 0.5 * cells_ + 0.01) - floor(hash(look + 0.9) * cells_)), 0.1) * step(cell.y, 1.0) * step(0.0, cell.y);
			bool shop = kind == 1 && walls != 1 && hash(look + 0.55) > 0.6;
			if (cell.y < 1.0 && (door > 0.5 || shop)) {
				vec2 open = door > 0.5 ? vec2(0.5, 1.0) : vec2(0.62, 0.55);
				float rise = up - (walls == 6 ? 1.1 : 0.0), leaf = (1.0 - smoothstep(open.x, open.x + pixel, in_.x)) * (1.0 - smoothstep(0.0, pixel, abs(rise - 1.05) - open.y)) * seen;
				c = mix(c, door > 0.5 ? mix(vec3(0.34, 0.24, 0.16), vec3(0.26, 0.31, 0.3), step(0.7, own)) * (1.0 - 0.25 * lines(at.x, 0.2, 0.04, pixel)) : vec3(0.13, 0.1, 0.08), leaf);
				if (shop && door < 0.5) lamps = 0.7 * leaf * vec3(1.35, 0.82, 0.32);
				window = 0.0;
			}
			float shutter = 0.0;
			if (window > 0.5) {
				window = mix(0.12, (1.0 - smoothstep(half_.x, half_.x + pixel, in_.x)) * (1.0 - smoothstep(half_.y, half_.y + pixel, in_.y)), seen);
				vec3 dark = vec3(0.1, 0.1, 0.12);
				if (pixel < 0.4) {
					// Shutters folded back beside some, and the depth of the wall around what is behind them.
					shutter = step(half_.x + 0.03, in_.x) * step(in_.x, 2.0 * half_.x) * step(in_.y, half_.y) * step(0.45, hash(look + 0.77)) * step(2.3 * half_.x, 0.5 * bay) * float(walls != 4);
					float paint = hash(look + 0.12);
					c = mix(c, (paint < 0.5 ? vec3(0.4, 0.29, 0.19) : paint < 0.75 ? vec3(0.3, 0.38, 0.33) : vec3(0.45, 0.2, 0.15)) * (1.0 - 0.3 * lines(up, 0.14, 0.03, pixel)), shutter);
					vec2 deep = abs((fract(cell) - 0.5) * vec2(bay, storey) + behind(vec2(0.0), walls == 0 ? 0.12 : 0.28));
					dark = deep.x < half_.x && deep.y < half_.y ? dark + 0.22 * lines(deep.x, 9.0, 0.09, pixel) * step(pixel, 0.15) : 0.6 * c;
				}
				c = mix(c, dark, window);
			}
			if (uNight > 0.0) lamps += window * step(0.5, hash(floor(cell.x) * 1.7 + floor(cell.y) * 9.1 + look * 23.0)) * vec3(1.35, 0.82, 0.32);
			if (window > 0.5 || door > 0.5 && cell.y < 1.0 && in_.x < 0.5) skin = -1;
			else if (shutter > 0.5) skin = PLANKS;
			else if (up < 0.6 && walls != 4 && walls != 6) (c = 0.85 * stone, skin = RUBBLE); // on a foot of stone
			vec2 block = vec2(at.x / 0.8 + 0.4 * floor(up / 0.45), up / 0.45);
			float cut = hash(floor(block.x) + 17.0 * floor(block.y) + look);
			if (vRuin == -2 && up < 1.0 + 1.3 * cut) c = mix((cut < 0.25 ? vec3(0.62, 0.4, 0.3) : stone * (0.7 + 0.6 * cut)), c, max(door, window)); // blocks of greater houses, none like the next
			// Shade under the eaves, and under each floor that stands out over the one below.
			c *= 1.0 - 0.38 * smoothstep(0.9, 0.0, vSize.y - up) * (roof == 5 ? 0.0 : 1.0);
			if (walls == 0) c *= 1.0 - 0.4 * smoothstep(0.55, 0.0, storey - up) * step(up, storey) * step(1.4 * storey, vSize.y);
		} else if (kind == 36) {
			// A niche with an image in it, and a light before it at night.
			vec2 p = vec2(vFace.x, up - 1.35);
			if (length(vec2(p.x, max(p.y, 0.0))) < 0.27 && p.y > -0.4) {
				c = length(vec2(p.x, max(p.y, 0.0) * 0.8)) < 0.1 && p.y < 0.13 ? mix(vec3(0.75, 0.68, 0.55), uDyes[0], step(p.y, -0.02)) : vec3(0.16, 0.14, 0.13);
				lamps = vec3(1.35, 0.82, 0.32) * smoothstep(0.5, 0.0, length(p + vec2(0.0, 0.35)));
			}
		} else if (kind == 22) {
			if (abs(vFace.x) < 0.45 && fract(look * 7.0) > 0.5 == vNormal.x + vNormal.y > 0.0) c = mix(c, vec3(0.13, 0.1, 0.08), smoothstep(1.2, 0.5, pixel)); // its low door
		} else if (kind == 7) {
			// Arches: the river runs under them.
			float span = vSize.x / max(1.0, floor(vSize.x / 14.0 + 0.5)), x = (fract((vFace.x - 0.5 * vSize.x) / span) - 0.5) * span;
			if (length(vec2(x / (0.42 * span), max(vFace.y, 0.0) / (vSize.y - min(0.8, 0.35 * vSize.y)))) < 1.0) discard;
		} else if (kind == 15) {
			// Weathered boards, or limewash; and a door.
			c = walls == 1 ? mix(c, vec3(0.6, 0.56, 0.48), 0.5) : mix(c, vec3(0.88, 0.84, 0.75), 0.55);
			if (walls != 1 && up < 2.1 && abs(vFace.x) < 0.5) c = vec3(0.28, 0.21, 0.15);
		} else if (vRuin == 0 && pixel < 0.6 && (walls == 1 ? up > vSize.y - abs(fract(at.x / 0.28) - 0.5) : up > vSize.y - 0.9 && lines(at.x, 1.8, 0.8, pixel) > 0.5)) discard; // battlements, or the points of a palisade
	}
	if (kind < 8) {
		// Weather: patches of new plaster and old, streaks where rain runs down, tiles laid at another time, moss out of the sun.
		// Read soft: stains have no edges.
		float worn = texture(uRock, vFace / 13.0 + 7.0 * vec2(own, look), 3.0).b - 0.5, streak = texture(uRock, vec2(vFace.x / 5.0, vFace.y / 40.0) + 3.0 * own, 1.5).b - 0.5;
		c *= 1.0 + 0.9 * worn + (vRoof > 0.5 ? 0.15 : 0.5) * streak;
		if (vRoof > 0.5) c *= 0.84 + 0.3 * hash(look + 0.63);
		if (vRoof > 0.5 && roof < 4) c = mix(c, vec3(0.36, 0.36, 0.24), clamp(0.1 - 4.0 * worn - 0.8 * dot(vNormal, SUN) - vMade.w, 0.0, 0.3) * step(0.4, hash(look + 0.27)));
	}
	if (vRuin == -1 && (vRoof > 0.5 || walls < 2 || walls > 4)) c = mix(vec3(0.66, 0.5, 0.32), vec3(0.74, 0.6, 0.42), own); // fresh from the wood
	if (vRuin > 0) {
		// Soot, or moss.
		float patch_ = hash(floor(vFace.x / 0.5) + 9.0 * floor(vFace.y / 0.4) + look);
		c = vRuin == 2 ? mix(0.55 * c, vec3(0.05, 0.045, 0.04), (walls == 2 || walls == 3 ? 0.0 : 0.35) + 0.6 * patch_) : mix(0.8 * c, vec3(0.3, 0.34, 0.2), 0.2 + 0.5 * patch_);
		lamps = vec3(0.0);
	}
	if (uCast.w > 0.0) {
		outColour = vec4(0.0);
		return;
	}
	vec3 n = kind == 11 ? green : normalize(vNormal);
	float open = 1.0;
	if (skin >= 0) {
		c *= scanned(at_, skin);
		vec3 tilt = reliefOf(at_, skin);
		n = normalize(n + tilt.x * vRight + tilt.y * (vNormal.z > 0.99 ? vec3(vRight.y, -vRight.x, 0.0) : cross(vRight, n) * sign(cross(vRight, n).z)));
		open = 1.4 * tilt.z; // 0.7 is their mean
	}
	// Snow slides off here and there, sooner on the sunny side.
	if (vRoof > 0.5) c = mix(c, vec3(0.88, 0.91, 0.95), vSnow * (0.65 + 0.3 * own) * (1.0 - 0.35 * max(0.0, dot(n.xy, SUN.xy))));
	sky = vLight.y * open * (vRoof > 0.5 ? 1.0 : mix(0.45, 0.9, clamp(vFace.y / 4.0, 0.0, 1.0)));
	float facing = vRoof > 0.5 ? roofed(dot(n, SUN)) : dot(n, SUN);
	outColour = vec4(air(shown(lit(c, daylight(facing, n.z, vLight.x, sky) + BOUNCE * vLight.x * sky, vec3(0.0))), uMpp), unsunned(facing, n.z, vLight.x, sky));
}
`;

// Ashes and grown-over ground about a ruin, and by night the light of a fire.
const groundVertex = /* glsl */ `${vertexHead}
out vec2 vQ;           // metres from the building's middle, east and south
flat out vec4 vBox;    // the way of the longer side, half its length and half its breadth
flat out float vDark;
void main() {
	float stands = raised(), reach = length(0.5 * size.xy) + 1.5;
	int kind = int(size.w + 0.5);
	bool fire = uNight > 0.3 && (kind == 23 || kind == 32 && size.x < 5.0);
	gl_Position = vec4(0.0);
	if (stands == 0.0 || ruin < 1 && !fire) return;
	vDark = fire ? -1.0 : ruin == 2 ? clamp(texture(uOnce, uOrigin + aPlace.xy / uBounds).b, 0.3, 0.65) : 0.25;
	vBox = vec4(aPlace.zw, 0.5 * size.xy + 0.2);
	if (fire) reach = kind == 23 ? 7.0 : 20.0;
	vQ = reach * aPosition.xy;
	gl_Position = lifted(place(uCorner + aPlace.xy + vQ, aGround.y + dot(aGround.zw, vQ)), 1.5);
}
`;

const groundFragment = /* glsl */ `
precision highp float;
in vec2 vQ;
in float vMpp;
flat in vec4 vBox;
flat in float vDark;
out vec4 outColour;
void main() {
	if (vDark < 0.0) {
		bool small = vBox.z < 1.0;
		float near = max(0.0, 1.0 - length(vQ) / (small ? 7.0 : 20.0));
		outColour = vec4(vec3(0.75, 0.34, 0.1) * near * near * (small ? 1.0 : 0.4), 0.0);
		return;
	}
	vec2 out_ = abs(vec2(dot(vQ, vBox.xy), dot(vQ, vec2(-vBox.y, vBox.x)))) - vBox.zw;
	float soft = max(vMpp, 0.6);
	outColour = vec4(0.02, 0.03, 0.06, 1.0) * vDark * (1.0 - smoothstep(-soft, soft, max(out_.x, out_.y)));
}
`;

/** Puffs of smoke over a roof at any time. */
const PUFFS = 10;

// Smoke from the hearths (TIME-050): out of the chimney, or through the thatch; from camp fires, and thick over a mine's sheds.
const smokeVertex = /* glsl */ `${vertexHead}
uniform float uTime;
out vec2 vCorner;
flat out float vThick;
void main() {
	gl_Position = vec4(0.0);
	float stands = raised(), own = fract(aGround.x * 91.3);
	int kind = int(size.w + 0.5);
	bool mined = aSince.x > 250.5 && aSince.x < 254.5 || kind == 25 || kind == 26, fire = kind == 23 || kind == 25 && size.z > 0.2 || kind == 26 || kind == 32 && size.x < 5.0 && uNight > 0.3;
	bool burns = ruin == 2 && texture(uOnce, uOrigin + aPlace.xy / uBounds).b > 0.95 && own < 0.4;
	if (burns) (mined = true, stands = 1.0, kind = 0, old = true);
	else if (ruin > 0 || stands < 1.0 || kind > 1 && kind != 22 && !fire || !fire && !mined && own > 0.3 + 0.25 * uSeason.x || made.y > 4.5 && own > 0.1) return;
	float age = fract(uTime * 0.09 + aPosition.z / ${PUFFS}.0 + own), radius = (0.5 + 2.6 * age) * (mined ? 1.8 : 1.0);
	vec2 top = roof(kind), at = uCorner + aPlace.xy + aPlace.zw * (fract(aGround.x * 57.3) - 0.5) * (old || fire ? 0.0 : 0.75) * size.x;
	at += vec2(0.92, 0.39) * 9.0 * pow(age, 1.4) + 0.5 * age * sin(vec2(1.7, 2.3) * uTime * 0.3 + 40.0 * own + 5.0 * aPosition.z);
	float high = aGround.y + (size.z + (fire ? 0.3 : top.x + (old ? 0.0 : 0.9)) + (mined ? 9.0 : 5.5) * (1.0 - (1.0 - age) * (1.0 - age))) / uLift;
	vCorner = aPosition.xy;
	vThick = (kind == 25 ? 0.3 : mined ? 0.7 : 0.5) * smoothstep(0.0, 0.1, age) * pow(1.0 - age, 1.5);
	vec4 middle = place(at, high);
	if (vMpp > 1.0) return;
	gl_Position = lifted(middle, 1.0) + vec4(aPosition.xy * radius * vec2(projectionMatrix[0][0], projectionMatrix[1][1]), 0.0, 0.0);
}
`;

const smokeFragment = /* glsl */ `
precision highp float;
in vec2 vCorner;
flat in float vThick;
uniform float uMpp;
out vec4 outColour;
${lightLibrary}
${airLibrary}
void main() {
	float a = vThick * smoothstep(1.0, 0.0, dot(vCorner, vCorner));
	if (a < 0.004) discard;
	outColour = vec4(air(vec3(0.74, 0.75, 0.77), uMpp), 1.0) * a;
}
`;

/** Corners of the walls, the gables and the slopes of the roof, then the chimney's, as aPosition has them, with their normals; `house`: where the chimney starts in the index. */
const shape = (() => {
	const position: number[] = [];
	const normal: number[] = [];
	const index: number[] = [];
	const face = (n: number[], ...corners: number[][]) => {
		const first = position.length / 3;
		for (const corner of corners) {
			position.push(...corner);
			normal.push(...n);
		}
		for (let k = 2; k < corners.length; k++) index.push(first, first + k - 1, first + k);
	};
	for (const s of [-1, 1]) {
		face([0, s, 0], [-1, s, 0], [1, s, 0], [1, s, 1], [-1, s, 1]);
		face([s, 0, 0], [s, -1, 0], [s, 1, 0], [s, 1, 1], [s, 0, 2], [s, -1, 1]);
		face([0, s, 1], [-1, s, 1], [1, s, 1], [1, 0, 2], [-1, 0, 2]);
		face([s, 0, 1], [s, -1, 1], [s, 1, 1], [s, 0, 2]); // where the ridge is short, a hipped end
	}
	const house = index.length;
	for (const s of [-1, 1]) {
		face([0, s, 0], [-1, s, 3], [1, s, 3], [1, s, 4], [-1, s, 4]);
		face([s, 0, 0], [s, -1, 3], [s, 1, 3], [s, 1, 4], [s, -1, 4]);
	}
	face([0, 0, 1], [-1, -1, 4], [1, -1, 4], [1, 1, 4], [-1, 1, 4]);
	return { position, normal, index, house };
})();

/** The shapes of masonry.ts, churches.ts and heaps.ts. */
const shapes = [...masonry, ...churches, heap];

/** What draws a building of this kind and these walls: -1 as a house; walls, towers round or, of mud, square, and square keeps; churches and their towers; heaps of spoil and of salt. */
const shapeOf = (kind: number, walls: number) =>
	kind === 12 || kind === 35
		? shapes.length - 1
		: kind === 2
			? BAY
			: kind === 3
				? TOWER
				: kind < 4 || kind > 6 || walls < 2
					? -1
					: kind === 4
						? STRETCH
						: kind === 6 || walls === 4
							? SQUARE
							: ROUND;

/** The buildings of raise's output by what draws them: houses, then each shape; long walls in stretches, churches in bays, and which bay each is. */
export function sorted(buildings: Float32Array) {
	const out = Array.from({ length: shapes.length + 1 }, (): [built: number[], bays: number[]] => [
		[],
		[]
	]);
	for (let k = 0; k < buildings.length; k += STRIDE) {
		const one = Array.from(buildings.subarray(k, k + STRIDE));
		const shape = shapeOf(one[7], Math.round(one[16]));
		const [x, y, e, s, long, wide, high] = one;
		const add = (shape: number, bay = 0, of = 1) => {
			out[shape + 1][0].push(...one);
			out[shape + 1][1].push(bay, of);
		};
		if (shape === STRETCH) {
			const n = Math.ceil(long / 13);
			for (let i = 0; i < n; i++) {
				const off = ((i + 0.5) / n - 0.5) * long;
				out[shape + 1][0].push(x + e * off, y + s * off, e, s, long / n, ...one.slice(5));
			}
		} else if (shape !== BAY) add(shape);
		else if (long < 1.1 * wide) add(APSE);
		else {
			const n = Math.max(2, Math.round(long / (long > 40 ? 5.2 : 4)));
			for (let i = 0; i < n; i++) add(BAY, i, n);
			for (const end of [-1, 1]) add(END, end);
			// A nave that rises over its aisles; its wings stand 0.18 of its length from the middle (Landmarks.cs).
			if (high > 1.4 * wide && long > 5 * wide)
				for (let i = 1; i < n; i++)
					if (Math.abs((i / n - 0.5 + 0.18) * long) > 1.9 * wide) add(FLYER, i, n);
		}
	}
	return out;
}

/** The houses of a tile. */
export type Houses = ReturnType<typeof houseMeshes>;

/** Corners, their normals, and the triangles between them. */
const corners = (position: number[], normal: number[], index: number[], size = 3) => ({
	position: new Float32BufferAttribute(position, size),
	normal: new Float32BufferAttribute(normal, 3),
	index: new Uint16BufferAttribute(index, 1)
});
const WALLS = corners(shape.position, shape.normal, shape.index);
const GROUND = corners(
	[-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
	new Array<number>(12).fill(0),
	[0, 1, 2, 0, 2, 3]
);
const cards = Array.from({ length: PUFFS }, (_, k) => k);
const SMOKE = corners(
	cards.flatMap((k) => [-1, -1, k, 1, -1, k, 1, 1, k, -1, 1, k]),
	new Array<number>(12 * PUFFS).fill(0),
	cards.flatMap((k) => [0, 1, 2, 0, 2, 3].map((v) => 4 * k + v))
);

/** `things` in this shape, all of them in the sphere `around`. */
function instanced(
	{ position, normal, index }: ReturnType<typeof corners>,
	things: InstancedInterleavedBuffer,
	around: Sphere
) {
	const geometry = new InstancedBufferGeometry();
	geometry.boundingSphere = around;
	geometry.setAttribute('aPosition', position);
	geometry.setAttribute('aNormal', normal);
	for (const [name, size, offset] of [
		['aPlace', 4, 0],
		['aSize', 4, 4],
		['aGround', 4, 8],
		['aLight', 4, 12],
		['aMade', 4, 16],
		['aSince', 2, 20]
	] as const)
		geometry.setAttribute(name, new InterleavedBufferAttribute(things, size, offset));
	geometry.setIndex(index);
	return geometry;
}

/** The buildings of a tile `span` metres across, from raise's output. */
export function houseMeshes(shared: Shared, built: Float32Array, span: number) {
	const [[houses], ...works] = sorted(built);
	const uniforms = {
		...shared,
		uCorner: { value: [0, 0] },
		uOrigin: { value: [0, 0] },
		uGrown: { value: 1 }
	};
	const clear = { transparent: true, premultipliedAlpha: true, depthWrite: false };
	const wallLook = material(vertex, fragment, uniforms, { side: 2 });
	const groundLook = material(groundVertex, groundFragment, uniforms, { ...clear, side: 2 });
	const smokeLook = material(smokeVertex, smokeFragment, uniforms, clear);
	const cells = inCells(Float32Array.from(houses), STRIDE, 9, span, 60).map((cell) => {
		const { things, around } = cell;
		const walls = new Mesh(instanced(WALLS, things, around), wallLook);
		const ground = new Mesh(instanced(GROUND, things, around), groundLook);
		const smoke = new Mesh(instanced(SMOKE, things, around), smokeLook);
		let homes = things.count;
		while (homes > 0 && inYard(things.array[(homes - 1) * STRIDE + 7])) homes--;
		ground.geometry.instanceCount = smoke.geometry.instanceCount = homes;
		[walls.renderOrder, ground.renderOrder, smoke.renderOrder] = [-1, 3, 4];
		return { ...cell, walls, ground, smoke, homes };
	});
	const stones = works.flatMap(([list, bays], shape) => {
		if (!list.length) return [];
		const { position, normal, out, index } = shapes[shape];
		const own = Float32Array.from(list);
		const geometry = instanced(
			corners(position, normal, index, 4),
			new InstancedInterleavedBuffer(own, STRIDE),
			around(own, STRIDE, 9, 150)
		);
		geometry.setAttribute('aOut', new Float32BufferAttribute(out, 3));
		if (bays.length)
			geometry.setAttribute('aBay', new InstancedBufferAttribute(Float32Array.from(bays), 2));
		const [vertex, fragment] =
			shape === shapes.length - 1
				? [heapVertex, heapFragment]
				: shape < masonry.length
					? [masonryVertex, masonryFragment]
					: [churchVertex, churchFragment];
		const look = material(
			vertexHead.replace('in vec3 aPosition;', 'in vec4 aPosition;') + vertex,
			fragment,
			{ ...uniforms, uShape: { value: shape } },
			{ side: 2 }
		);
		const mesh = new Mesh(geometry, look);
		mesh.renderOrder = -1;
		return [mesh];
	});
	for (const mesh of [...cells.map((c) => c.walls), ...stones]) mesh.layers.enable(CASTS);
	const meshes = [...cells.flatMap((c) => [c.walls, c.ground, c.smoke]), ...stones];
	const group = new Group();
	if (meshes.length) group.add(...meshes);
	return {
		group,
		uniforms,
		/** Lays the tile's corner at (x, y) metres from the point looked at, and draws what is small only where `sees` tells that a nearest device pixel covers less than a metre. */
		lay: ([x, y]: number[], sees: (corner: number[], span: number) => number) => {
			uniforms.uCorner.value = [x, y];
			settle(group, [x, y], shared.uLift.value);
			for (const { walls, smoke, homes, things, corner, wide } of cells) {
				const near = sees([x + corner[0], y + corner[1]], wide) < 1;
				smoke.visible = near;
				walls.geometry.instanceCount = near ? things.count : homes;
				walls.geometry.setDrawRange(0, near ? shape.index.length : shape.house);
			}
		},
		destroy: () => {
			for (const mesh of meshes) mesh.geometry.dispose();
			for (const look of [wallLook, groundLook, smokeLook, ...stones.map((m) => m.material)])
				look.dispose();
		}
	};
}
