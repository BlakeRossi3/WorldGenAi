import { error } from '@sveltejs/kit';
import { loadWorld, parseSeed } from '#lib/data/world.ts';
import type { PageLoad } from './$types';

// The map is a client-only canvas, and worlds come from the engine API at runtime.
export const ssr = false;
export const prerender = false;

export const load: PageLoad = async ({ params, fetch }) => {
	const seed = parseSeed(params.seed);
	if (seed === null) error(404, 'A seed is a whole number from 0 to 4294967295.');
	return { seed, world: await loadWorld(seed, fetch) };
};
