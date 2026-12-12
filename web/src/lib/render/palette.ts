/** "Atlas" palette (docs/STYLE_GUIDE.md). Hand-tuned; never generate colors randomly. */
export const atlas = {
	parchment: 0xefe3c8,
	ink: 0x3b2f24,
	inkFaded: 0x8a7558,
	sea: 0xc9d3c4,
	river: 0x6d8584,
	/** Land tint by landform (index = contract landform: 1 plains, 2 hills, 3 mountains, 4 plateau). */
	landform: [0, 0xefe3c8, 0xe6d6b4, 0xcfbb98, 0xe3cfa8],
	lava: 0xa4462f
} as const;
