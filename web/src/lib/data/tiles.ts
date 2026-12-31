import type { MapInfo } from './contract.ts';

/** Heights a tile holds beyond each of its edges (TerrainTile.Border). */
export const BORDER = 8;

/** Values to a point of a brook (TerrainDetail.BrookStride). */
export const BROOK = 5;

/** A building (Chronicler.Peoples Building): its middle across and down the tile, 0 to 1. */
export interface Building {
	x: number;
	y: number;
	/** The way its front runs, about a unit vector. */
	way: [number, number];
	/** Along its front, across it and up to its eaves, metres. */
	width: number;
	depth: number;
	height: number;
	/** 0 cottage, 1 house, 2 church, 3 steeple, 4 wall, 5 tower, 6 keep, 7 bridge, 8 fence, 9 stall, 10 haystack, 11 garden, 12 spoil heap, 13 mine shaft, 15 windmill, 16 its sails, 17 mill wheel, 18 a block of cut stone, 19 a quarry (its height is how deep it is). */
	kind: number;
	/** 0 to 255, its own. */
	look: number;
	/** 0 timber frame, 1 logs, 2 stone, 3 brick, 4 earth, 5 turf, 6 reed on stilts. */
	walls: number;
	/** 0 thatch, 1 tiles, 2 slate, 3 shingle, 4 turf, 5 flat. */
	roof: number;
	/** Which of 4 colours of roofs and 4 of limewash its country has (tonesLibrary). */
	tint: [roof: number, wash: number];
}

/** Of the values of a tile's planes, in their order (TileExporter). */
const STEPS = [1, 1, 1, 1, 1, 4, 4, 2, 2, 1, 1, 1];

/** 0, 1, 2, 3, 4 … were 0, -1, 1, -2, 2 … */
const unfold = (value: number) => (value >> 1) ^ -(value & 1);

/** A terrain tile: heights with a border, and per pixel inside it water, rainfall, nearness to water and light. */
export interface TerrainTile {
	/** (size + 2 BORDER)² heights above sea level, metres, row-major, border included; over water, its surface. */
	elevation: Float32Array<ArrayBuffer>;
	/** size² water codes (0 land, 1 ocean, 2 lake), row-major. */
	cover: Uint8Array;
	/** size² water depths as √(depth / 1,250 m) × 255; on land, how sandy it is × 255. */
	depth: Uint8Array;
	/** size² annual rainfall in 16 mm steps. */
	rain: Uint8Array;
	/** size² heights above the nearest river or lake, metres (255: none near, or higher). */
	hand: Uint8Array;
	/** size² distances from a river's water, decimetres (255: beyond 25 m). */
	bank: Uint8Array;
	/** size² shares of the sun that hills hide × 255. */
	shadow: Uint8Array;
	/** size² shares of the sky seen × 255. */
	sky: Uint8Array;
	/** size² shares of the land used: 0 wild, up to 178 under the plough, 255 built up. */
	use: Uint8Array;
	/** size² distances from a road, 32nds of a pixel (255: far). */
	road: Uint8Array;
	/** size² depths of glacier ice in 2 m steps; 50 at its edge, less where the ground stands above it (0: 100 m or more). */
	ice: Uint8Array;
	/** size² ranks of the place whose land it is: 0 a town, 1 its main streets, 2 to 250 villages, the later settled the higher, 251 to 254 mines of coal, copper, iron, silver, gold and gems, 255 none. */
	rank: Uint8Array;
	/** size² shares of a delta's reach, 1 + 254 × share, that it had when it filled the sea there; 0 where none did. */
	silt: Uint8Array;
	/** Its stretches of brook, BROOK values a point down the stream: across and down the tile (0 to 1), width, height of the water and distance from the spring, metres. */
	brooks: Float32Array<ArrayBuffer>[];
	/** On the finest tiles, the buildings that stand on it. */
	buildings: Building[];
}

/**
 * Decodes the engine's binary tile format (TileExporter): float32 lowest elevation and step, then (size + 2 BORDER)²
 * elevation levels stored as folded differences from the prediction left + up − up-left (a plane of low bytes,
 * then one of high bytes), then size² bytes each of cover, depth, rain, hand, bank, shadow, sky, use,
 * road, ice, rank and silt, as folded differences too and in STEPS, then its brooks (how many, uint16, and for each its points, uint16, and their float32s), then 14 bytes a building.
 */
export function decodeTile(buffer: ArrayBuffer, map: MapInfo): TerrainTile {
	const size = map.tileSize;
	const side = size + 2 * BORDER;
	const n = side * side;
	const view = new DataView(buffer);
	const [low, step] = [view.getFloat32(0, true), view.getFloat32(4, true)];
	const bytes = new Uint8Array(buffer);
	const level = new Int32Array(n);
	const elevation = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		const [row, column] = [Math.floor(i / side), i % side];
		const predicted =
			row && column
				? level[i - 1] + level[i - side] - level[i - side - 1]
				: column
					? level[i - 1]
					: row
						? level[i - side]
						: 0;
		level[i] = predicted + unfold(bytes[8 + i] | (bytes[8 + n + i] << 8));
		elevation[i] = (low + level[i] * step - map.seaLevel) * map.metresPerElevation;
	}
	let next = 8 + n * 2 + 12 * size * size;
	const count = () => view.getUint16((next += 2) - 2, true);
	const brooks = Array.from({ length: count() }, () =>
		new Float32Array(count() * BROOK).map(() => view.getFloat32((next += 4) - 4, true))
	);
	const buildings: Building[] = [];
	for (let p = next; p < buffer.byteLength; p += 14)
		buildings.push({
			x: view.getUint16(p, true) / 65536,
			y: view.getUint16(p + 2, true) / 65536,
			way: [view.getInt8(p + 4) / 127, view.getInt8(p + 5) / 127],
			width: view.getUint16(p + 6, true) / 10,
			depth: view.getUint16(p + 8, true) / 10,
			height: bytes[p + 10] / 4,
			kind: bytes[p + 11] & 63,
			look: bytes[p + 12],
			walls: bytes[p + 13] & 7,
			roof: (bytes[p + 13] >> 3) & 7,
			tint: [bytes[p + 11] >> 6, bytes[p + 13] >> 6]
		});
	const plane = (k: number) => {
		const values = new Uint8Array(buffer, 8 + n * 2 + k * size * size, size * size);
		for (let i = 0; i < values.length; i++) {
			const [left, up] = [i % size ? values[i - 1] : 0, i >= size ? values[i - size] : 0];
			let predicted = left + up;
			if (i % size && i >= size) {
				predicted -= values[i - size - 1];
				predicted = Math.min(Math.max(predicted, Math.min(left, up)), Math.max(left, up));
			}
			values[i] = predicted + unfold(values[i]);
		}
		return STEPS[k] > 1 ? values.map((v) => Math.min(255, v * STEPS[k])) : values;
	};
	return {
		elevation,
		cover: plane(0),
		depth: plane(1),
		rain: plane(2),
		hand: plane(3),
		bank: plane(4),
		shadow: plane(5),
		sky: plane(6),
		use: plane(7),
		road: plane(8),
		ice: plane(9),
		rank: plane(10),
		silt: plane(11),
		brooks,
		buildings
	};
}

/**
 * How long (ms) a tile's answer may take to begin before another server is asked too: the first is then still starting, for up to 15 s (D-103).
 * Longer where tiles take long to come, as they do over a weak signal, which must not carry them twice.
 */
const PATIENCE = 2000;
let usual = 0; // how long the last tiles took, ms

/** Fetches tile (z, x, y) of a world from the engine API. */
export async function fetchTile(
	seed: number,
	engineVersion: string,
	map: MapInfo,
	z: number,
	x: number,
	y: number,
	fetchFn: typeof fetch = fetch
): Promise<TerrainTile> {
	// The engine version makes the URL immutable: a new engine's tiles never come from an old cache.
	const url = `/api/worlds/${seed}/tiles/${z}/${x}/${y}?v=${engineVersion}`;
	const asked = performance.now();
	const first = fetchFn(url);
	const patience = Math.min(Math.max(PATIENCE, 3 * usual), 3 * PATIENCE);
	const late = new Promise<true>((resolve) => setTimeout(resolve, patience, true));
	const slow = (await Promise.race([first, late])) === true;
	const response = await (slow ? Promise.race([first, fetchFn(`${url}&again`)]) : first);
	if (!response.ok) throw new Error(`Tile ${z}/${x}/${y}: HTTP ${response.status}`);
	const buffer = await response.arrayBuffer();
	usual = 0.7 * usual + 0.3 * (performance.now() - asked);
	return decodeTile(buffer, map);
}
