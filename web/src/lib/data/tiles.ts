/** A terrain tile: elevation and water depth with a one-pixel border, and water cover for the pixels inside. */
export interface TerrainTile {
	/** (size + 2)² elevations in [0, 1], row-major, border included. */
	elevation: Float32Array;
	/** (size + 2)² water depths below the sea or lake surface, in elevation units (0 on land). */
	depth: Float32Array;
	/** size² water codes (0 land, 1 ocean, 2 lake), row-major. */
	cover: Uint8Array;
}

/**
 * Decodes the engine's binary tile format (TileExporter): float32 lowest and highest elevation and deepest water, then
 * (size + 2)² uint16 LE elevations and as many depths, each scaled over that range, then size² cover bytes.
 */
export function decodeTile(buffer: ArrayBuffer, size: number): TerrainTile {
	const n = (size + 2) ** 2;
	const view = new DataView(buffer);
	const [low, high, deepest] = [0, 4, 8].map((at) => view.getFloat32(at, true));
	const elevation = new Float32Array(n);
	const depth = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		elevation[i] = low + (view.getUint16(12 + i * 2, true) / 65535) * (high - low);
		depth[i] = (view.getUint16(12 + (n + i) * 2, true) / 65535) * deepest;
	}
	return { elevation, depth, cover: new Uint8Array(buffer, 12 + n * 4, size * size) };
}

/** Fetches tile (z, x, y) of a world from the engine API. */
export async function fetchTile(
	seed: number,
	z: number,
	x: number,
	y: number,
	size: number,
	signal?: AbortSignal,
	fetchFn: typeof fetch = fetch
): Promise<TerrainTile> {
	const response = await fetchFn(`/api/worlds/${seed}/tiles/${z}/${x}/${y}`, { signal });
	if (!response.ok) throw new Error(`Tile ${z}/${x}/${y}: HTTP ${response.status}`);
	return decodeTile(await response.arrayBuffer(), size);
}
