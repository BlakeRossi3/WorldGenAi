/** "Atlas" palette for what is drawn over the terrain (docs/STYLE_GUIDE.md). Hand-tuned; never generate colours randomly. */
export const atlas = {
	parchment: 0xefe3c8,
	ink: 0x3b2f24,
	inkFaded: 0x8a7558,
	sea: 0xc9d3c4,
	waterName: 0xe4eef0,
	waterDeep: 0x1d3a4c,
	nightDeep: 0x10151f
} as const;

/** What realms are tinted with: the inks of old political maps, apart from each other and from the land's greens. */
export const REALMS = [
	0xb5523b, 0x3f6d8c, 0xc99a35, 0x6f4f86, 0x3c7f6a, 0xa8446a, 0x7d8a3a, 0x4a5a9a, 0xc97a4a,
	0x2f8a99, 0x8a5a3a, 0x9a78b0, 0x5f7f4f
];
