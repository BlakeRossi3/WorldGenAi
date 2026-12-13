import { plantTrees } from './vegetation.ts';

/** Plants a tile's trees off the main thread (ZOOM-019): messages are plantTrees' arguments with an id. */
self.onmessage = ({
	data: { id, args }
}: MessageEvent<{ id: number; args: Parameters<typeof plantTrees> }>) => {
	const trees = plantTrees(...args);
	self.postMessage({ id, trees }, { transfer: [trees.buffer] });
};
