import { SCHEMA_VERSION, type WorldDocument } from './contract';

/** Largest valid world seed (seeds are unsigned 32-bit integers, see engine WorldSeed). */
export const MAX_SEED = 4_294_967_295;

/** Parses a seed from a URL segment. Returns null unless it is a plain integer in [0, MAX_SEED]. */
export function parseSeed(text: string): number | null {
	if (!/^\d{1,10}$/.test(text)) return null;
	const value = Number(text);
	return value <= MAX_SEED ? value : null;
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
			`World schema v${String(version)} is not supported (this app reads v${SCHEMA_VERSION}).`
		);
	}
}

/** Fetches a generated world from the engine API. */
export async function loadWorld(
	seed: number,
	fetchFn: typeof fetch = fetch
): Promise<WorldDocument> {
	const response = await fetchFn(`/api/worlds/${seed}`);
	if (!response.ok) {
		throw new WorldLoadError(`The engine answered ${response.status} for seed ${seed}.`);
	}
	const doc: unknown = await response.json();
	assertSupported(doc);
	return doc;
}
