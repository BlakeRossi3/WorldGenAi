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
			`This world comes from a different engine (schema v${String(version)}; this page reads ` +
				`v${SCHEMA_VERSION}). Reload the page to update it.`
		);
	}
}

/** Fetches a generated world from the engine API; failures are WorldLoadErrors worded for the reader. */
export async function loadWorld(
	seed: number,
	fetchFn: typeof fetch = fetch
): Promise<WorldDocument> {
	const response = await fetchFn(`/api/worlds/${seed}`).catch(() => null);
	if (!response?.ok) {
		throw new WorldLoadError(
			response && response.status < 500
				? `The engine has no world ${seed} (it answered ${response.status}).`
				: 'The engine is not answering. Try again in a moment.'
		);
	}
	const doc: unknown = await response.json();
	assertSupported(doc);
	return doc;
}
