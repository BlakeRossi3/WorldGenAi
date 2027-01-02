import type { MapInfo } from '#lib/data/contract.ts';
import { BORDER, type TerrainTile } from '#lib/data/tiles.ts';
import { clamp, hash, smooth } from './cells.ts';
import { builtFrom } from './past.ts';
import { swing } from './seasons.ts';

/**
 * What grows where at close zoom (D-022). The engine's climate decides the mean tree cover a spot allows (the same
 * limits as its biomes); stands, groves and clearings break it up; each tree on a global lattice picks a species by
 * how well its niche fits (temperature, rainfall, how close it stands to water) and grows its own crown from a hash.
 * Everything is a pure function of position, so tiles agree along their edges and a world always grows the same
 * forest.
 */

/** Conditions at one spot of ground. */
export interface Ground {
	/** Position on the map, metres. */
	x: number;
	y: number;
	/** 0 land, 1 ocean, 2 lake. */
	water: number;
	/** Mean annual temperature, °C. */
	t: number;
	/** Annual rainfall, mm. */
	rain: number;
	/** Height above the nearest river or lake, metres (Infinity if none is near). */
	hand: number;
	/** Distance from a river's water, metres (Infinity beyond 25 m). */
	bank: number;
	/** Height above sea level, metres. */
	metres: number;
	/** Rise over run. */
	slope: number;
	/** Rise over run southwards: positive on slopes facing north. */
	south: number;
	/** Snow cover, 0–1. */
	snow: number;
	/** Share of the ground under blown sand. */
	sand: number;
	/** How much people use it: 0 wild .. 0.7 all fields .. 1 built up. */
	use: number;
	/** Metres from a road (Infinity beyond 8 pixels). */
	road: number;
}

/** Crown forms the tree shader draws (trees.ts). */
export const Shape = {
	conifer: 0, // spire: a star of branch tips around a bright apex
	pine: 1, // open tufts of needles with branches between
	lobed: 2, // a dome of leafy lobes
	lacy: 3, // small lobes with sky between
	willow: 4, // soft, streaked with drooping twigs
	column: 5, // narrow and tall: cypress, poplar
	umbrella: 6, // flat-topped and wide: acacia, stone pine
	palm: 7, // feathered fronds that arch and droop
	shrub: 8,
	datePalm: 9, // many stiff fronds
	boulder: 10
} as const;

interface Species {
	shape: number;
	/** Crown radius range, metres. */
	radius: [number, number];
	/** Height range, metres. */
	height: [number, number];
	/** Sunlit foliage, 0xRRGGBB. */
	colour: number;
	/** Chance (0–1) a tree is in flower. */
	bloom?: number;
	/** Whether it sheds its leaves for the winter. */
	sheds?: boolean;
	/** How well the spot suits it; weights between species. */
	niche: (g: Ground) => number;
}

// 1 within [b, c], 0 outside [a, d], smooth between.
const band = (v: number, a: number, b: number, c: number, d: number) =>
	smooth((v - a) / (b - a)) * (1 - smooth((v - c) / (d - c)));

/** Rainfall (mm) below which land is desert, and below which it is grassland or savanna, at `t` °C: Biomes.cs. */
export const dryLimit = (t: number) => 250 + 12 * Math.max(0, t);
const grassLimit = (t: number) => 500 + 25 * Math.max(0, t);

/** Ground a river or lake keeps wet: up to a metre above it, or a few metres from a river's edge; none from 6 m
 * above or 20 m away. */
const riparian = (g: Ground) =>
	Math.max(1 - smooth((g.hand - 1) / 5), 1 - smooth((g.bank - 4) / 16));

/** Marsh: flat ground barely above the water in a wet climate. */
const marsh = (g: Ground) =>
	(1 - smooth((g.hand - 0.5) / 1.5)) *
	(1 - smooth((g.slope - 0.02) / 0.04)) *
	smooth((g.rain - 500) / 300);

/** Mangrove: tropical tidal flats with plenty of rain, on some stretches of coast and not others. */
function mangrove(g: Ground): number {
	const m =
		smooth((g.t - 22) / 2) *
		smooth((g.rain - 1300) / 400) *
		(1 - smooth((g.metres - 1.5) / 1.5)) *
		(1 - smooth((g.slope - 0.03) / 0.05));
	return m && m * smooth((noise(g.x / 900, g.y / 900, 7) - 0.55) / 0.1);
}

/**
 * Sand at the water's edge, further up in some places than in others (not where mangroves grow, on rivers' mud, nor in
 * basins below the sea's level).
 */
const beach = (g: Ground) =>
	g.water === 0 &&
	g.metres > -1 &&
	g.metres < 2.5 + 4 * noise(g.x / 90, g.y / 90, 18) &&
	g.hand > 4 &&
	mangrove(g) < 0.5;

/** Bare rock the waves wash and the spray salts, where a shore is too steep to hold sand: some metres up, the steeper the higher. */
function rocky(g: Ground): number {
	if (g.water !== 0 || g.metres < -1 || g.metres > 26 || g.hand <= 4) return 0;
	const steep = smooth((g.slope - 0.15) / 0.3);
	return steep * smooth((3 + 14 * steep + 8 * noise(g.x / 90, g.y / 90, 18) - g.metres) / 4);
}

// Species by region, from forestry and ecology references (D-022): tall dark spires in the cold north, broad domes in
// temperate forest, cypress, olive and stone pine where it is warm and dry, palms on warm coasts and at desert water,
// acacias on the savanna, layered rainforest with rare giant emergents, willows and poplars along rivers.
const species: Species[] = [
	// Boreal and mountain conifers.
	{
		shape: Shape.conifer,
		radius: [2, 3.4],
		height: [16, 32],
		colour: 0x2f4430,
		niche: (g) => band(g.t, -0.5, 2.5, 4, 9) * smooth((g.rain - 300) / 200)
	},
	{
		shape: Shape.conifer,
		radius: [2.4, 4],
		height: [22, 38],
		colour: 0x2d4736,
		niche: (g) => band(g.t, 1.5, 4, 9, 14) * smooth((g.rain - 800) / 500)
	},
	{
		shape: Shape.conifer,
		radius: [1.9, 3.1],
		height: [14, 26],
		colour: 0x6c8044,
		sheds: true,
		niche: (g) => 0.35 * band(g.t, -0.5, 1.5, 2, 6)
	},
	{
		shape: Shape.pine,
		radius: [2, 3.4],
		height: [15, 28],
		colour: 0x48603a,
		niche: (g) => 0.8 * band(g.t, 0.5, 3.5, 12, 18) * (1 - 0.6 * smooth((g.rain - 900) / 600))
	},
	{
		shape: Shape.lacy,
		radius: [1.6, 2.8],
		height: [12, 22],
		colour: 0x6f8443,
		sheds: true,
		niche: (g) => 0.3 * band(g.t, 0.5, 2.5, 9, 13)
	},
	// Krummholz: stunted conifers at the treeline.
	{
		shape: Shape.conifer,
		radius: [0.7, 1.4],
		height: [1.5, 4],
		colour: 0x2f4634,
		niche: (g) => 3 * band(g.t, 0, 0.7, 1.3, 2)
	},
	// Temperate broadleaves: oak, beech, maple.
	{
		shape: Shape.lobed,
		radius: [3.5, 6.5],
		height: [16, 28],
		colour: 0x3e5c2b,
		sheds: true,
		niche: (g) => band(g.t, 5, 8, 15, 19) * band(g.rain, 450, 650, 1500, 2200)
	},
	{
		shape: Shape.lobed,
		radius: [3.5, 6],
		height: [22, 35],
		colour: 0x4c6c2e,
		sheds: true,
		niche: (g) => band(g.t, 4, 7, 12, 15) * smooth((g.rain - 700) / 400)
	},
	{
		shape: Shape.lobed,
		radius: [3, 5],
		height: [16, 26],
		colour: 0x587530,
		sheds: true,
		niche: (g) => 0.6 * band(g.t, 3, 6, 14, 18)
	},
	// Along rivers and lakes: willow, alder, poplar.
	{
		shape: Shape.willow,
		radius: [2.5, 4.5],
		height: [8, 16],
		colour: 0x74854f,
		sheds: true,
		niche: (g) => 2.5 * riparian(g) * band(g.t, 0.5, 3.5, 17, 21)
	},
	{
		shape: Shape.lobed,
		radius: [2, 3.5],
		height: [12, 20],
		colour: 0x3b5632,
		sheds: true,
		niche: (g) => 1.5 * riparian(g) * band(g.t, 1.5, 4, 14, 18)
	},
	{
		shape: Shape.column,
		radius: [1.4, 2.2],
		height: [20, 30],
		colour: 0x5d7c3a,
		sheds: true,
		niche: (g) => 1.2 * riparian(g) * band(g.t, 4, 8, 18, 23)
	},
	// Warm and dry: cypress, holm oak, olive, stone pine.
	{
		shape: Shape.column,
		radius: [0.9, 1.5],
		height: [10, 20],
		colour: 0x2a3b2b,
		niche: (g) => 0.8 * band(g.t, 11, 14, 20, 23) * band(g.rain, 250, 400, 900, 1200)
	},
	{
		shape: Shape.lobed,
		radius: [2.5, 4.5],
		height: [8, 16],
		colour: 0x3e4c2e,
		niche: (g) => band(g.t, 11, 13, 19, 22) * band(g.rain, 350, 500, 1000, 1300)
	},
	{
		shape: Shape.lacy,
		radius: [2, 3.5],
		height: [5, 9],
		colour: 0x7c8466,
		niche: (g) => 0.9 * band(g.t, 13, 15, 21, 24) * band(g.rain, 250, 350, 800, 1100)
	},
	{
		shape: Shape.umbrella,
		radius: [3.5, 6],
		height: [12, 20],
		colour: 0x475a30,
		niche: (g) => 0.5 * band(g.t, 12, 14, 19, 22) * band(g.rain, 300, 450, 900, 1200)
	},
	// Tropical forest, flowering now and then; giant emergents over the rainforest; palms in its understorey.
	{
		shape: Shape.lobed,
		radius: [4, 8],
		height: [25, 40],
		colour: 0x3a5829,
		bloom: 0.015,
		niche: (g) => band(g.t, 16, 20, 40, 45) * smooth((g.rain - 800) / 400)
	},
	{
		shape: Shape.lobed,
		radius: [9, 14],
		height: [45, 60],
		colour: 0x486832,
		bloom: 0.04,
		niche: (g) => 0.06 * band(g.t, 19, 22, 40, 45) * smooth((g.rain - 1600) / 400)
	},
	{
		shape: Shape.palm,
		radius: [2.5, 4],
		height: [8, 16],
		colour: 0x4c7b2f,
		niche: (g) => 0.25 * band(g.t, 19, 22, 40, 45) * smooth((g.rain - 1400) / 400)
	},
	{
		shape: Shape.lobed,
		radius: [2, 3.5],
		height: [6, 12],
		colour: 0x2f4c27,
		niche: (g) => 30 * mangrove(g)
	},
	// Savanna: umbrella acacias.
	{
		shape: Shape.umbrella,
		radius: [3, 6.5],
		height: [5, 11],
		colour: 0x6d723b,
		niche: (g) => band(g.t, 15, 19, 40, 45) * band(g.rain, 200, 350, 1000, 1400)
	},
	// Coconut palms on warm coasts; date palms where water crosses hot dry land.
	{
		shape: Shape.palm,
		radius: [3.5, 5],
		height: [15, 25],
		colour: 0x6f8c2e,
		niche: (g) =>
			4 * smooth((g.t - 20) / 3) * smooth((g.rain - 700) / 500) * (1 - smooth((g.metres - 4) / 14))
	},
	{
		shape: Shape.datePalm,
		radius: [3, 4.5],
		height: [10, 20],
		colour: 0x6f7651,
		niche: (g) => 3 * smooth((g.t - 16) / 4) * (1 - smooth((g.rain - 500) / 300)) * riparian(g)
	},
	// Scrub: desert bushes and maquis.
	{
		shape: Shape.shrub,
		radius: [0.7, 1.8],
		height: [1, 3],
		colour: 0x626b42,
		niche: (g) =>
			(0.03 + 2 * (1 - smooth((g.rain - dryLimit(g.t)) / (grassLimit(g.t) - dryLimit(g.t))))) *
			(1 - 0.8 * riparian(g))
	}
];

/** Gradient noise around 0.5, roughly in [0, 1], on a unit lattice, one pattern per `salt` (RENDER-013: value noise
 * looked blocky). The shader's `vnoise` is the same function. */
export function noise(x: number, y: number, salt: number): number {
	const i = Math.floor(x);
	const j = Math.floor(y);
	const fx = x - i;
	const fy = y - j;
	const corner = (a: number, b: number, dx: number, dy: number) => {
		const h = hash(a, b, salt);
		return ((h & 65535) / 32768 - 1) * dx + ((h >>> 16) / 32768 - 1) * dy;
	};
	const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
	const u = fade(fx);
	const v = fade(fy);
	const a = corner(i, j, fx, fy);
	const b = corner(i + 1, j, fx - 1, fy);
	const c = corner(i, j + 1, fx, fy - 1);
	const top = a + (b - a) * u;
	const n = top + (c + (corner(i + 1, j + 1, fx - 1, fy - 1) - c) * u - top) * v;
	return Math.min(1, Math.max(0, 0.5 + 1.7 * n));
}

/**
 * Mean annual temperature (°C) at the treeline (RENDER-012): about 1,300 m below the snowline, with an alpine belt of
 * meadow, then scree, between them.
 */
const TREELINE = 2.5;

/** Mean annual temperature (°C) at `metres` above sea level where the snowline stands at `line` (D-020). */
export const temperature = (line: number, metres: number) =>
	-6 + (6.5 * (line - Math.max(0, metres))) / 1000;

/**
 * Reads interior pixel (i, j) of a tile into `g`: `x0`, `y0` is the tile's corner and `pixel` its pixel size, in
 * metres; `line` is the snowline at that row.
 */
export function readGround(
	tile: TerrainTile,
	map: MapInfo,
	x0: number,
	y0: number,
	pixel: number,
	line: number,
	i: number,
	j: number,
	g: Ground
): Ground {
	const size = map.tileSize;
	const n = size + 2 * BORDER;
	const c = (j + BORDER) * n + i + BORDER;
	const p = j * size + i;
	const e = tile.elevation;
	const k = 1 / (2 * pixel);
	const dx = (e[c + 1] - e[c - 1]) * k;
	const dy = (e[c + n] - e[c - n]) * k;
	g.x = x0 + (i + 0.5) * pixel;
	g.y = y0 + (j + 0.5) * pixel;
	g.water = tile.cover[p];
	g.metres = e[c];
	g.slope = Math.sqrt(dx * dx + dy * dy);
	g.south = dy;
	g.t = temperature(line, g.metres);
	g.rain = tile.rain[p] * 16;
	// Valleys have smooth sides; the wet ground at their foot has ragged edges.
	g.hand =
		tile.hand[p] === 255 ? Infinity : tile.hand[p] * (0.4 + 1.2 * noise(g.x / 130, g.y / 130, 21));
	g.bank = tile.bank[p] === 255 ? Infinity : tile.bank[p] / 10;
	g.sand = g.water ? 0 : tile.depth[p] / 255;
	g.use = tile.use[p] / 255;
	g.road = tile.road[p] === 255 ? Infinity : (tile.road[p] / 32) * pixel;
	// Snow lies up to 500 m lower on shaded north faces, and not on cliffs. Nothing grows on glaciers either.
	g.snow =
		tile.ice[p] > 47
			? 1
			: clamp((g.metres - line + 150 + 500 * clamp(dy)) / 300) * (1 - clamp((g.slope - 0.8) / 0.3));
	return g;
}

/** An empty Ground to read into. */
export const ground = (): Ground => ({
	x: 0,
	y: 0,
	water: 0,
	t: 0,
	rain: 0,
	hand: 0,
	bank: 0,
	metres: 0,
	slope: 0,
	south: 0,
	snow: 0,
	sand: 0,
	use: 0,
	road: Infinity
});

/** Whether the spot is a field: fields fill the land around a village one by one, and leave woods and pasture between. */
const tilled = (g: Ground) =>
	g.use > 0 ? smooth((1.2 / 0.05) * (Math.min(1, g.use / 0.7) - furlong(g.x, g.y).poor) + 0.5) : 0;

/**
 * How far a place must have grown to plough pixel (i, j), where `g` is read: 0 to 1, or 2 if it never does. Its furlong is
 * ploughed as one, by how much of the land is used at its middle; as that may lie off the tile, the slope here is followed
 * to it, as in ground.ts.
 */
function ploughed(
	{ use }: TerrainTile,
	size: number,
	pixel: number,
	i: number,
	j: number,
	g: Ground
) {
	const reach = Math.round(Math.max(1, Math.min(32, 150 / pixel)));
	const ends = (v: number) => [Math.max(v - reach, 0), Math.min(v + reach, size - 1)];
	const [[w, e], [n, s]] = [ends(i), ends(j)];
	const [west, east, north, south] = [
		use[j * size + w],
		use[j * size + e],
		use[n * size + i],
		use[s * size + i]
	];
	const here = use[j * size + i];
	if (here > 0.72 * 255 || here + west + east + north + south === 0) return 2;
	const { aside, poor } = furlong(g.x, g.y);
	const share =
		here +
		((east - west) / (e - w)) * (aside[0] / pixel) +
		((south - north) / (s - n)) * (aside[1] / pixel);
	return share > 0 ? Math.max(0.02, 1 - Math.min(1, share / 255 / 0.7) + poor) : 2;
}

/** The strip of ploughland a spot lies on, as furlong() in ground.ts lays it out. */
export function furlong(x: number, y: number) {
	const [GREAT, DEEP] = [850, 190];
	const at = [x, y].map((v, k) => v / GREAT + 0.05 * noise(x / 256, y / 256, 58 + k));
	const [i, j] = at.map(Math.floor);
	let [d1, d2, bx, by, cx, cy] = [9, 9, 0, 0, 0, 0];
	for (let k = 0; k < 9; k++) {
		const [a, b] = [i + (k % 3) - 1, j + Math.floor(k / 3) - 1];
		const [rx, ry] = [a, b].map(
			(c, n) => c + 0.08 + (0.84 * hash(a, b, 63 + n)) / 4294967296 - at[n]
		);
		const d = rx * rx + ry * ry;
		if (d < d1) [d2, d1, bx, by, cx, cy] = [d1, d, rx, ry, a, b];
		else if (d < d2) d2 = d;
	}
	const field = hash(cx, cy, 65) / 4294967296;
	const turn = 2 * Math.PI * field;
	const id = cx * 7 + cy * 1009;
	const px = (Math.cos(turn) * bx + Math.sin(turn) * by) * GREAT;
	const py = (Math.cos(turn) * by - Math.sin(turn) * bx) * GREAT;
	const row = Math.floor(py / DEEP);
	const wide = 90 + (190 * hash(id, row, 53)) / 4294967296;
	const from = hash(id, row, 54) / 4294967296;
	const column = Math.floor(px / wide + from);
	const [u, v] = [px - (column - from) * wide, py - row * DEEP];
	const [ax, ay] = [u - wide / 2, v - DEEP / 2];
	const aside = [
		Math.cos(turn) * ax - Math.sin(turn) * ay,
		Math.sin(turn) * ax + Math.cos(turn) * ay
	];
	const poor = (wave: number, salt: number) =>
		noise((at[0] * GREAT + aside[0]) / wave, (at[1] * GREAT + aside[1]) / wave, salt);
	return {
		/** Metres to its nearest edge. */
		edge: Math.min(u, wide - u, v, DEEP - v, 0.35 * GREAT * (Math.sqrt(d2) - Math.sqrt(d1))),
		/** Whether a hedge grows around it. */
		hedged: hash(id + column, row, 56) >= 0.45 * 4294967296,
		/** The number of its great field, 0 to 1. */
		field,
		/** Whether it is no field but a wood, kept for poles and fuel. */
		copse: hash(id + column, row, 55) > 0.93 * 4294967296,
		/** The way to its middle, metres, where it is told whether it is a field. */
		aside,
		/** The share of its land a place must use there for it to be a field. */
		poor: (0.1 + 0.65 * poor(500, 50) + 0.35 * poor(170, 51)) / 1.2
	};
}

/**
 * Whether people leave a tree to grow at a spot that is ploughed, by its `luck`: many in the hedges, but not where canals or rice
 * banks part the fields, and far apart single ones, for shade.
 */
const spare = (g: Ground, luck: number) => {
	if (!enclosed(g) || g.road < 5) return false;
	if (luck > 0.9997) return true;
	return luck < 0.15 && inHedge(g);
};

/** Whether a hedge runs there. */
const inHedge = (g: Ground) => {
	const { edge, hedged, field } = furlong(g.x, g.y);
	return hedged && edge < 1.8 && !paddy(g, field);
};

/** Whether the spot is ploughland where there is wood enough for hedges and copses. */
const enclosed = (g: Ground) =>
	g.use > 0 && g.use <= 0.7 && g.t >= 3 && g.rain >= 1.4 * dryLimit(g.t);

/** Whether a great field grows rice. */
const paddy = (g: Ground, field: number) =>
	field < smooth((g.t - 20) / 2) * smooth((g.rain - 900) / 200);

/** Whether the spot lies in a copse among the fields. */
const copsed = (g: Ground) => {
	if (!enclosed(g)) return false;
	const { edge, field, copse } = furlong(g.x, g.y);
	return copse && edge > 3 && !paddy(g, field);
};

/** How far the spot is built up. */
const town = (g: Ground) => smooth((g.use - 0.7) / 0.1);

/**
 * Mean tree cover (0–1) the climate and the ground allow: desert scrub, scattered trees on grassland, savanna
 * woodland, closed forest once rain passes the grassland limit; galleries along rivers, fewer trees in marshes, none
 * above the treeline, on cliffs, under snow, in water or on beaches (except palms on warm ones).
 */
export function canopy(g: Ground): number {
	if (g.road < 1.5) return 0;
	if (g.water !== 0 || g.bank < 1.5) return 0;
	const soil = 1 - rocky(g);
	if (beach(g)) return 0.3 * soil * smooth((g.t - 20) / 3) * smooth((g.rain - 700) / 500);
	const dry = dryLimit(g.t);
	const grass = grassLimit(g.t);
	const open = g.t < 18 ? 0.06 : 0.22;
	let c =
		g.rain < dry
			? (0.05 * g.rain) / dry
			: g.rain < grass
				? open * (0.4 + (0.6 * (g.rain - dry)) / (grass - dry))
				: open + (1 - open) * smooth((g.rain - grass) / (0.4 * grass));
	const mangal = mangrove(g);
	c = Math.max(c, 0.85 * riparian(g), mangal);
	// Bushes find water under the dry riverbeds of deserts, but not under dunes or salt.
	const wash = g.hand - 1 - Math.max(0, (500 - g.rain) / 20);
	const arid = clamp(4 * (0.95 - g.rain / dry));
	c = Math.max(c, 0.24 * arid * clamp(g.metres) * (1 - smooth((wash - 1) / 5))) * (1 - g.sand);
	c += 1.2 * c * (1 - c) * Math.min(0.5, Math.max(-0.5, 2 * g.south)); // shaded slopes keep their water
	c *= 1 - 0.6 * marsh(g) * (1 - mangal);
	const built = town(g);
	c = c * (1 - tilled(g)) * (1 - built) + 0.07 * built; // in yards and gardens a few
	return (
		c *
		soil *
		smooth((g.t - TREELINE + 1.5) / 3) *
		(1 - smooth((g.slope - 0.7) / 0.7)) *
		(1 - smooth(g.snow / 0.3))
	);
}

/** Patterns that thicken and thin the woods, from thickets to whole regions: size (m), strength, salt. */
export const GROVES = [
	[19, 0.26, 20],
	[55, 0.39, 2],
	[140, 0.65, 1],
	[380, 0.6, 22],
	[1000, 0.6, 23],
	[2700, 0.6, 24],
	[7300, 0.55, 25],
	[20000, 0.5, 26]
] as const;

/**
 * Tree cover at the spot: `canopy` scattered into denser and thinner patches at every scale (groves on grassland and
 * savanna, thickets and thinner stands in forest), thinner high above the brooks, where the ground is dry, and opening
 * into meadows where it is thinnest. The shader's cover() is the same, with the trees that stand alone drawn by its lone(). `least`: how wooded people keep it.
 */
export function cover(g: Ground, least = 0): number {
	const wild = canopy(g);
	if (wild === 0) return 0;
	const c = Math.max(wild, least);
	let n = -0.3 * smooth((g.hand - 25) / 130);
	for (const [size, strength, salt] of GROVES)
		n += strength * (noise(g.x / size, g.y / size, salt) - 0.5);
	const wood = clamp(c + (0.5 + 2.4 * c * (1 - c)) * n) * (1 - 0.9 * smooth((-n - 0.45) / 0.2));
	return Math.max(wood, 0.1 * wild) * (1 - 0.75 * town(g)); // no groves in the streets; a few trees stand alone
}

/** Share of the ground's lattice points where a boulder lies: many on scree and among crags, a few on cold open ground. */
const boulders = (g: Ground) =>
	(0.004 +
		0.02 * smooth((4 - g.t) / 8) +
		0.2 * rocky(g) +
		0.16 * band(g.slope, 0.35, 0.6, 0.7, 0.9)) *
	(1 - g.snow) *
	(1 - g.sand) *
	(1 - clamp(3 * g.use));

/** Metres between neighbouring points of the lattice trees grow on. */
const SPACING = 3.2;

/** Floats per tree in plantTrees' output. */
export const TREE_STRIDE = 19;

/** The stretches of wood that are felled together, large and small with ragged edges: metres across, weight, salt. */
export const COUPES = [
	[420, 1.25, 66],
	[90, 1, 61],
	[26, 0.4, 67]
] as const;

/** How long the stand at a spot is spared, 0 the first felled to 1 the last; its values are about evenly spread. */
export const spared = (x: number, y: number) =>
	smooth(
		0.5 +
			COUPES.reduce((sum, [wave, k, salt]) => sum + k * (noise(x / wave, y / wave, salt) - 0.5), 0)
	);

/** Where buildings stand, a little beyond their walls, so no tree grows into them, and what lies bare around quarries and windmills: 1 a pixel. */
function footprints({ buildings }: TerrainTile, size: number, pixel: number): Uint8Array {
	const built = new Uint8Array(size * size);
	for (const { x, y, way, width, depth, kind } of buildings) {
		const beyond = kind === 15 ? 25 : kind === 19 ? 18 : kind === 25 ? 12 : 2;
		const reach = Math.ceil((Math.hypot(width, depth) / 2 + beyond) / pixel);
		const [ci, cj] = [Math.floor(x * size), Math.floor(y * size)];
		for (let j = Math.max(0, cj - reach); j <= Math.min(size - 1, cj + reach); j++)
			for (let i = Math.max(0, ci - reach); i <= Math.min(size - 1, ci + reach); i++) {
				const [dx, dy] = [(i + 0.5 - x * size) * pixel, (j + 0.5 - y * size) * pixel];
				if (
					Math.abs(dx * way[0] + dy * way[1]) < width / 2 + beyond &&
					Math.abs(dy * way[0] - dx * way[1]) < depth / 2 + beyond
				)
					built[j * size + i] = 1;
			}
	}
	return built;
}

/**
 * The trees on a tile: a candidate on every point of one global hex lattice (SPACING metres, jittered), kept with the
 * tile's cover there (thinned for big crowns, so they don't pile up), choosing a species by niche × a grove pattern
 * per species, and its size, lean, colour and form from a hash of the point and the world `seed`. `x0`, `y0` is the
 * tile's corner and `pixel` its pixel size in metres; `snowline` the snowline (m) at its top and bottom edge. `kept`: only
 * the trees people keep, in hedges, orchards and gardens, which show from further off.
 *
 * Returns TREE_STRIDE floats a tree, shortest first (so taller crowns draw over lower ones): x, y (metres from the
 * tile's corner), crown radius, height, shape, form seed (0–1), lean x, y (metres the crown stands off its trunk's
 * base), r, g, b (0–1), bloom (0 none, else 1–4 a flower colour, 5 that of fruit trees in spring), the ground's height (m), the year's mean temperature and its swing (seasons.ts), 1 if it sheds its leaves (2 to 3 if it is coppiced, by its stand), and when it stands (past.ts): the rank of the place
 * whose land it is on, how far that must have grown to clear the spot, and below which share of the woods left it is felled (-2 for the trees of orchards and hedges, which come as the place grows). Where rock and scree keep trees out, boulders lie instead.
 */
export function plantTrees(
	tile: TerrainTile,
	map: MapInfo,
	x0: number,
	y0: number,
	pixel: number,
	snowline: [number, number],
	seed: number,
	kept = false
): Float32Array {
	const size = map.tileSize;
	const width = size * pixel;
	const row = SPACING * 0.866;
	const cell = SPACING * row;
	const g = ground();
	const weights = new Float64Array(species.length);
	const trees: number[][] = [];
	const u = (h: number, k: number) => ((h >>> (16 * k)) & 0xffff) / 65536;
	const built = footprints(tile, size, pixel);
	const at = (i: number, j: number) =>
		tile.elevation[(j + BORDER) * (size + 2 * BORDER) + i + BORDER];
	/** The ground at a spot between the four height samples around it. */
	const footing = (x: number, y: number) => {
		const [fi, fj] = [x / pixel - 0.5, y / pixel - 0.5];
		const [ci, cj] = [Math.floor(fi), Math.floor(fj)];
		const [ti, tj] = [fi - ci, fj - cj];
		return (
			(at(ci, cj) * (1 - ti) + at(ci + 1, cj) * ti) * (1 - tj) +
			(at(ci, cj + 1) * (1 - ti) + at(ci + 1, cj + 1) * ti) * tj
		);
	};
	/** By the hills around, as daylight() has it (space.ts), brightness on screen going by the square root or so. */
	const shade = (p: number) =>
		(0.7 * (1 - tile.shadow[p] / 255) + 0.3 * (tile.sky[p] / 255)) ** (1 / 2.2);
	const tint = (colour: number, light: number, hue: number) =>
		[16, 8, 0].map((shift, k) =>
			clamp((((colour >> shift) & 255) / 255) * light * (1 + hue * [0.18, 0.1, -0.22][k]))
		);
	// Orchards, and a tree or two at the ends of a garden: olives where it is warm and dry, dates in the desert, palms in the wet
	// heat, else apples and pears; and by a church or on a square, limes, oaks or cypresses.
	for (const { x, y, way, width: long, depth, kind } of tile.buildings) {
		if (kind !== 29 && kind !== 11 && !(kind === 2 && long > 9)) continue;
		const great = kind === 2 || (kind === 29 && long > 5); // by a church, on a square or green
		const [aside, back] = kind === 2 ? [long / 2 + 6, depth / 2 + 6] : [0.42 * long, 0.42 * depth];
		const spots = kind === 29 ? 1 : 4;
		for (let k = 0; k < spots; k++) {
			const [e, s] = spots > 1 ? [k & 1 ? aside : -aside, k & 2 ? back : -back] : [0, 0];
			const at = [x * width + way[0] * e - way[1] * s, y * width + way[1] * e + way[0] * s];
			const [h1, h2] = [1, 2].map((n) => hash(Math.floor(x0 + at[0]), Math.floor(y0 + at[1]), n));
			const [i, j] = at.map((v) => Math.floor(v / pixel));
			if (i < 0 || j < 0 || i >= size || j >= size) continue;
			if (spots > 1 && u(hash(h1, h2, seed), 0) > (kind === 2 ? 0.6 : 0.3)) continue;
			const p = j * size + i;
			const line = snowline[0] + ((snowline[1] - snowline[0]) * (j + 0.5)) / size;
			readGround(tile, map, x0, y0, pixel, line, i, j, g);
			if (g.road < 3 || g.t < 2 || g.water || (kind === 2 && built[p])) continue;
			const [warm, dry] = [g.t > 13.5, g.rain < 1.3 * dryLimit(g.t)];
			// Crown radius, height, shape, colour, bloom and whether it sheds its leaves.
			const [radius, height, shape, colour, bloom, sheds] =
				g.t > 19 && dry
					? [3, 11, Shape.datePalm, 0x6f7651, 0, 0]
					: g.t > 20
						? [2.4, 7, Shape.palm, 0x5d8a30, 0, 0]
						: great
							? warm
								? [1.5, 15, Shape.column, 0x2a3b2b, 0, 0]
								: [4, 14, Shape.lobed, 0x43592d, 0, 1]
							: warm && g.rain < 950
								? [2.3, 5, Shape.lacy, 0x7c8466, 0, 0]
								: [2.1, 4.8, Shape.lobed, 0x4a6431, 5, 1];
			const grow = 0.75 + 0.5 * u(h1, 0);
			const since = kind === 11 ? builtFrom(g.use, tile.rank[p]) : 0.4;
			trees.push([
				...[at[0], at[1], radius * grow, height * grow, shape, u(h1, 1), 0.3 * u(h2, 0), 0],
				...tint(colour, shade(p) * (0.85 + 0.3 * u(h2, 1)), 0),
				...[bloom, footing(at[0], at[1])],
				...[g.t, swing(line, g.rain)],
				...[sheds, tile.rank[p], since, -2]
			]);
		}
	}
	for (let r = Math.floor(y0 / row) - 1; r * row < y0 + width + row; r++) {
		for (let q = Math.floor(x0 / SPACING) - 1; q * SPACING < x0 + width + SPACING; q++) {
			const h1 = hash(q, r, seed);
			const luck = u(hash(h1, 12, seed), 0);
			if (kept && luck > 0.15 && luck <= 0.9997) continue;
			const h2 = hash(h1, 1, seed);
			const h3 = hash(h1, 2, seed);
			const x = (q + (r & 1) * 0.5 + (u(h1, 0) - 0.5) * 0.7) * SPACING;
			const y = (r + (u(h1, 1) - 0.5) * 0.7) * row;
			const [i, j] = [Math.floor((x - x0) / pixel), Math.floor((y - y0) / pixel)];
			if (i < 0 || j < 0 || i >= size || j >= size) continue;
			const line = snowline[0] + ((snowline[1] - snowline[0]) * (j + 0.5)) / size;
			readGround(tile, map, x0, y0, pixel, line, i, j, g);
			const rank = tile.rank[j * size + i];
			const house = built[j * size + i];
			// Behind the houses of a town a tree grows up here and there, as high as the roofs.
			const yard =
				g.use > 0.72 &&
				rank < 251 &&
				!house &&
				g.road >= 3.5 &&
				luck < 0.05 * smooth(g.rain / dryLimit(g.t) - 0.6);
			const planted = yard || spare(g, luck);
			if (kept && !planted) continue;
			const shaw = copsed(g);
			// As it was before anyone came; then whoever ploughs or builds here clears it.
			const { use, road } = g;
			[g.use, g.road] = [0, Infinity];
			const c = cover(g, shaw ? 0.75 : 0);
			const clears = Math.min(
				ploughed(tile, size, pixel, i, j, g),
				use > 0.7 ? builtFrom(use, rank) + 0.02 : 2,
				road < 1.5 ? 0.05 : 2,
				house ? 0.9 : 2
			);
			const felled = clamp(
				0.35 * u(hash(h1, 11, seed), 0) + 0.65 * spared(x, y) + 0.3 * Math.min(1, use / 0.7)
			);
			// People leave trees by the water, in copses, and in the hedges between their fields, where they come with the hedge; last they fell those that stand alone.
			const since =
				shaw || (!house && road > 5 && g.bank < 9 && luck < 0.4)
					? [rank, 2, 0.02]
					: [
							rank,
							clears,
							planted ? -2 : (0.02 + 0.97 * felled) * (u(h2, 0) < 0.1 * canopy(g) ? 0.25 : 1)
						];
			const shaded = shade(j * size + i);
			const foot = footing(x - x0, y - y0);
			if (!planted && !shaw && enclosed({ ...g, use, road }) && road > 4 && inHedge(g)) {
				// The hedge itself: thorn and hazel, kept low.
				const grow = 0.8 + 0.4 * u(h2, 0);
				trees.push([
					...[x - x0, y - y0, 2.1 * grow, (1.5 + u(h3, 0)) * grow, Shape.shrub, u(h1, 1), 0, 0],
					...tint(0x40562c, shaded * (0.85 + 0.3 * u(h2, 1)), u(h3, 1) - 0.5),
					...[u(h3, 1) < 0.3 ? 5 : 0, foot, g.t, swing(line, g.rain)],
					...[g.t < 15 ? 1 : 0, rank, clears, -2]
				]);
				continue;
			}
			if (!planted && (c <= 0 || u(h2, 0) >= c)) {
				const size = 0.3 + 2.2 * u(h3, 1) ** 4;
				if (u(h3, 0) < boulders(g) && g.water === 0) {
					const grey = shaded * (0.55 + 0.17 * u(h2, 1));
					trees.push([
						...[x - x0, y - y0, size, size * (0.6 + 0.5 * u(h2, 0)), Shape.boulder, u(h1, 0), 0, 0],
						...[grey, grey * 0.97, grey * 0.92, 0, foot - 0.1 * size],
						...[g.t, swing(line, g.rain), 0, rank, clears, -1]
					]);
				}
				continue;
			}

			// Species: niche weights, gathered into groves by a pattern of its own each.
			const sand = beach(g);
			let total = 0;
			for (let s = 0; s < species.length; s++) {
				const fit = sand && species[s].shape !== Shape.palm ? 0 : Math.max(0, species[s].niche(g));
				weights[s] = fit && fit * (0.25 + 1.5 * noise(g.x / 110, g.y / 110, 10 + s));
				total += weights[s];
			}
			if (total <= 0) continue;
			let pick = u(h2, 1) * total;
			let s = 0;
			while (s < species.length - 1 && (pick -= weights[s]) >= 0) s++;
			const sp = species[s];

			// Big crowns claim several lattice points.
			const mean = (sp.radius[0] + sp.radius[1]) / 2;
			if (u(h3, 0) * Math.PI * mean * mean > 1.8 * cell) continue;

			// Stunted towards the treeline; tall trees have the wide crowns.
			const h4 = hash(h1, 3, seed);
			const vigour = 0.35 + 0.65 * smooth((g.t - TREELINE + 1.5) / 4);
			const grow = u(h3, 1);
			const radius = (sp.radius[0] + (sp.radius[1] - sp.radius[0]) * grow) * vigour;
			const height =
				(sp.height[0] + (sp.height[1] - sp.height[0]) * (0.6 * grow + 0.4 * u(h4, 1))) * vigour;
			const palm = sp.shape === Shape.palm || sp.shape === Shape.datePalm;
			const lean = (palm ? 0.5 + 2.5 * u(h4, 0) : 0.3 * u(h4, 0)) * (radius / 4);
			const angle = u(hash(h1, 8, seed), 0) * 2 * Math.PI;
			// Each tree a little lighter or darker, yellower or bluer; neighbours in a stand alike.
			const h5 = hash(h1, 4, seed);
			const light = shaded * (0.82 + 0.3 * u(h5, 0) + 0.16 * (noise(g.x / 60, g.y / 60, 4) - 0.5));
			const hue = u(h5, 1) - 0.5;
			const rgb = tint(sp.colour, light, hue);
			const bloom =
				sp.bloom && u(hash(h1, 5, seed), 0) < sp.bloom ? 1 + (hash(h1, 6, seed) % 4) : 0;
			// Beside the fields they are coppiced, but for some left tall for beams.
			const copse = rank > 1 && rank < 251 && use < 0.4 && g.t > 3 && u(h5, 0) < 0.9;
			const stand = [x, y].map((v) => Math.floor((v + 25 * noise(x / 40, y / 40, 62)) / 85));
			trees.push([
				x - x0,
				y - y0,
				radius,
				height,
				sp.shape,
				u(hash(h1, 7, seed), 0),
				lean * Math.cos(angle),
				lean * Math.sin(angle),
				rgb[0],
				rgb[1],
				rgb[2],
				bloom,
				foot,
				g.t,
				swing(line, g.rain),
				!sp.sheds ? 0 : copse ? 2 + u(hash(stand[0], stand[1], seed), 0) : 1,
				...since
			]);
		}
	}
	trees.sort((a, b) => a[3] - b[3]);
	return Float32Array.from(trees.flat());
}
