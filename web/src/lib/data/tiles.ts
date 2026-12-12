/** A terrain tile: elevation with a one-pixel border (for shading), and water cover for the pixels inside. */
export interface TerrainTile {
	/** (size + 2)² elevations in [0, 1], row-major, border included. */
	elevation: Float32Array;
	/** size² water codes (0 land, 1 ocean, 2 lake), row-major. */
	cover: Uint8Array;
}

/** Decodes the engine's binary tile format (TileExporter): (size + 2)² uint16 LE elevations, then size² cover bytes. */
export function decodeTile(buffer: ArrayBuffer, size: number): TerrainTile {
	const n = (size + 2) ** 2;
	const view = new DataView(buffer);
	const elevation = new Float32Array(n);
	for (let i = 0; i < n; i++) elevation[i] = view.getUint16(i * 2, true) / 65535;
	return { elevation, cover: new Uint8Array(buffer, n * 2, size * size) };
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
