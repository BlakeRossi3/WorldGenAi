import { expect, it } from 'vitest';
import type { WorldDocument } from '#lib/data/contract.ts';
import { cellMap } from './realms.ts';

it('gives every map unit to its nearest site', () => {
	// Three cells in a row, whose edges are x = 2 and x = 4.
	const mesh = {
		cellCount: 3,
		sites: [1, 1, 3, 1, 5, 1],
		vertexCount: 8,
		vertices: [0, 0, 2, 0, 4, 0, 6, 0, 0, 2, 2, 2, 4, 2, 6, 2],
		cellOffsets: [0, 4, 8, 12],
		cellVertices: [0, 1, 5, 4, 1, 2, 6, 5, 2, 3, 7, 6]
	};
	const cells = cellMap({ map: { width: 6, height: 2 }, mesh } as unknown as WorldDocument);
	expect([...cells]).toEqual([0, 0, 1, 1, 2, 2, 0, 0, 1, 1, 2, 2]);
});
