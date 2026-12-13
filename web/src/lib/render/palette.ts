/** "Atlas" palette (docs/STYLE_GUIDE.md). Hand-tuned; never generate colors randomly. */
export const atlas = {
	parchment: 0xefe3c8,
	ink: 0x3b2f24,
	inkFaded: 0x8a7558,
	sea: 0xc9d3c4,
	river: 0x6d8584,
	/** Land tint by landform (index = contract landform: 1 plains, 2 hills, 3 mountains, 4 plateau). */
	landform: [0, 0xefe3c8, 0xe6d6b4, 0xcfbb98, 0xe3cfa8],
	lava: 0xa4462f,
	/**
	 * Soft land tint by biome (index = contract biome), darkened on raised ground by `landform`: ice, tundra, alpine,
	 * boreal, temperate and temperate-rain forest, grassland, desert, savanna, tropical forest, rainforest, marsh.
	 */
	biome: [
		0xefe3c8, 0xf3efe6, 0xe2dccb, 0xdcd2bf, 0xccceb0, 0xd9d6b1, 0xcfd0ad, 0xece0b9, 0xf0dcb0,
		0xeadcab, 0xd8d6aa, 0xcdcfa3, 0xd5d7bd
	],
	/** Fill of forest symbols (inked in `ink`), and of marsh and grass tufts. */
	tree: 0xc3c49c
} as const;
