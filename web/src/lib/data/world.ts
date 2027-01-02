import { ENGINE_VERSION, SCHEMA_VERSION, type CellMesh, type WorldDocument } from './contract.ts';
import { unpack } from './packed.ts';

/** Largest valid world seed (seeds are unsigned 32-bit integers, see engine WorldSeed). */
export const MAX_SEED = 4_294_967_295;

/** What a seed may be, for messages. */
export const SEED_RULE = 'A seed is a number from 0 to 4294967295 or a word such as dragonfall.';

/**
 * Checks a seed from a URL segment or the seed box: a plain integer in [0, MAX_SEED], or a word the engine hashes
 * (WorldSeed.TryParse: 1–64 letters, digits, spaces, hyphens, apostrophes, starting with a letter). Returns the
 * seed as the API takes it, or null.
 */
export function parseSeed(text: string): string | null {
	if (/^\d{1,10}$/.test(text)) return Number(text) <= MAX_SEED ? text : null;
	return /^\p{L}[\p{L}\p{Nd} '-]{0,63}$/u.test(text) ? text : null;
}

/** A random seed for the "Forge a World" button. UI randomness is fine; generation never uses it. */
export function randomSeed(): number {
	return Math.floor(Math.random() * (MAX_SEED + 1));
}

export class WorldLoadError extends Error {}

/** Throws unless the document is a shape this build of the web app understands. */
export function assertSupported(doc: unknown): asserts doc is WorldDocument {
	if (typeof doc !== 'object' || doc === null)
		throw new WorldLoadError('World data is not an object.');
	const version = (doc as { schemaVersion?: unknown }).schemaVersion;
	if (version !== SCHEMA_VERSION) {
		throw new WorldLoadError(
			`This world comes from a different engine (schema v${String(version)}; this page reads ` +
				`v${SCHEMA_VERSION}). Reload the page to update it.`
		);
	}
}

/** Fetches a generated world from the engine API; failures are WorldLoadErrors worded for the reader. */
export async function loadWorld(
	seed: string,
	fetchFn: typeof fetch = fetch
): Promise<WorldDocument> {
	const response = await fetchFn(
		`/api/worlds/${encodeURIComponent(seed)}?v=${ENGINE_VERSION}`
	).catch(() => null);
	if (!response?.ok) {
		throw new WorldLoadError(
			response && response.status < 500
				? `The engine has no world ${seed} (it answered ${response.status}).`
				: 'The engine is not answering. Try again in a moment.'
		);
	}
	const [doc] = unpack(await response.arrayBuffer());
	assertSupported(doc);
	return doc;
}

const spots = new Map<string, Promise<number[]>>();

/**
 * Fetches where one thing of the history is, by its place in the history's list; empty if nowhere in particular. `works/3`: x, y (map units), what it is built of,
 * warmth (C) and rain (mm). `battles/3`, of a war: the same. `caves/3`, of the map's cell 3: the same, then x, y of a point in front of it. `camps/3`, of a disaster, a city stormed: the same, then x, y of the city. `lakes/3`: see unpack (lakes.ts). `roads/x/y`: the points of the road nearest to a point of the map.
 */
export function loadSpot(seed: number, spot: string): Promise<number[]> {
	const key = `${seed}/${spot}`;
	if (!spots.has(key)) spots.set(key, askSpot(`/api/worlds/${key}?v=${ENGINE_VERSION}`));
	return spots.get(key)!;
}

/** Asks again when the engine can't be reached: a castle must not be missing for good because a phone lost its signal. */
async function askSpot(url: string): Promise<number[]> {
	for (;;) {
		const response = await fetch(url).catch(() => null);
		if (response && response.status < 500)
			return response.ok ? ((await response.json()) as number[]) : [];
		await new Promise((again) => setTimeout(again, 3000));
	}
}

const loadPlaces = async <T>(seed: number, what: string): Promise<T[]> => {
	const response = await fetch(`/api/worlds/${seed}/${what}?v=${ENGINE_VERSION}`).catch(() => null);
	return response?.ok ? ((await response.json()) as T[]) : [];
};

/** Fetches where the summits stand (x, y, metres): the ranges', then the volcanoes'; none if the engine fails to answer. */
export const loadSummits = (seed: number) => loadPlaces<number[]>(seed, 'summits');

/** A town as the map names it: kind 0 for the capital, 1 for cities, 2 for towns, 3 for small ones. */
export interface Town {
	name: string;
	kind: number;
	x: number;
	y: number;
}

/** Fetches the towns, greatest first; none if the engine fails to answer. */
export const loadTowns = (seed: number) => loadPlaces<Town>(seed, 'towns');

/** The map cell of a town or another place on land: that of the land nearest to it, as the middle of a port's country may be nearer to the sea's. */
export function cellOf(
	{ water, sites, cellCount }: CellMesh,
	{ x, y }: { x: number; y: number }
): number {
	let [cell, least] = [0, Infinity];
	for (let c = 0; c < cellCount; c++) {
		const away = water[c] ? Infinity : (sites[2 * c] - x) ** 2 + (sites[2 * c + 1] - y) ** 2;
		if (away < least) [cell, least] = [c, away];
	}
	return cell;
}

/** Fetches how high each river's water stands (metres) at each point of its course; or none. */
export const loadRiverLevels = (seed: number) => loadPlaces<number[]>(seed, 'rivers');

/** Fetches where lava has run: for each volcano its flows, the longest first, each x, y, x, y ... in map units; or none. */
export const loadLava = (seed: number) => loadPlaces<number[][]>(seed, 'lava');
