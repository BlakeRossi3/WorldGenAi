import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION, SCHEMA_VERSION } from './contract';
import {
	assertSupported,
	loadWorld,
	MAX_SEED,
	parseSeed,
	randomSeed,
	WorldLoadError
} from './world';

describe('parseSeed', () => {
	it('accepts unsigned 32-bit integers and words', () => {
		for (const good of [
			'0',
			'42',
			String(MAX_SEED),
			'dragonfall',
			'The Grey Marches',
			"Hal's-End",
			'Ærø'
		]) {
			expect(parseSeed(good)).toBe(good);
		}
	});

	it('rejects everything else', () => {
		const bad = [
			'',
			'-1',
			'4294967296',
			'12.5',
			' 42',
			'1e3',
			'99999999999',
			'4dragons',
			'dragon!',
			'a/b'
		];
		for (const text of [...bad, 'a'.repeat(65)]) {
			expect(parseSeed(text)).toBeNull();
		}
	});
});

describe('randomSeed', () => {
	it('stays in range', () => {
		for (let i = 0; i < 100; i++) {
			const seed = randomSeed();
			expect(Number.isInteger(seed) && seed >= 0 && seed <= MAX_SEED).toBe(true);
		}
	});
});

describe('assertSupported', () => {
	it('rejects unknown schema versions', () => {
		expect(() => assertSupported({ schemaVersion: SCHEMA_VERSION + 1 })).toThrow(WorldLoadError);
		expect(() => assertSupported(null)).toThrow(WorldLoadError);
	});
});

describe('loadWorld', () => {
	/** A document as the engine sends it, all of it in the outline. */
	const packed = (doc: unknown) => {
		const outline = new TextEncoder().encode(JSON.stringify({ j: [doc] }));
		return new Blob([new Uint32Array([outline.length]), outline]);
	};
	const world = {
		schemaVersion: SCHEMA_VERSION,
		engineVersion: 'test',
		seed: 7,
		map: {
			width: 10,
			height: 10,
			spacing: 1,
			seaLevel: 0.2,
			riverFlux: 30,
			archetype: 'archipelago',
			kilometresPerUnit: 1.25,
			metresPerElevation: 5000,
			tileSize: 256,
			maxZoom: 13,
			snowlineNorth: 3000,
			snowlineSouth: 3500
		},
		mesh: {
			cellCount: 0,
			sites: [],
			vertexCount: 0,
			vertices: [],
			cellOffsets: [0],
			cellVertices: [],
			elevation: [],
			water: [],
			downstream: [],
			flux: [],
			landform: [],
			temperature: [],
			rainfall: [],
			biome: []
		},
		ranges: [],
		volcanoes: [],
		waters: [],
		reefs: [],
		rivers: []
	};

	it('fetches from the engine API', async () => {
		let requested = '';
		const fake = ((url: string) => {
			requested = url;
			return Promise.resolve(new Response(packed(world)));
		}) as typeof fetch;
		await expect(loadWorld('7', fake)).resolves.toEqual(world);
		expect(requested).toBe(`/api/worlds/7?v=${ENGINE_VERSION}`);
		await loadWorld('The Grey Marches', fake);
		expect(requested).toBe(`/api/worlds/The%20Grey%20Marches?v=${ENGINE_VERSION}`);
	});

	it('words failures for the reader', async () => {
		const answer = (status: number) =>
			(() => Promise.resolve(new Response('nope', { status }))) as typeof fetch;
		await expect(loadWorld('7', answer(404))).rejects.toThrow(/no world 7.*404/);
		await expect(loadWorld('7', answer(502))).rejects.toThrow(/not answering/);
		const offline = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;
		await expect(loadWorld('7', offline)).rejects.toThrow(WorldLoadError);
	});
});
