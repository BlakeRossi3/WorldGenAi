import { error } from '@sveltejs/kit';
import { parseSeed, SEED_RULE } from '#lib/data/world.ts';
import type { PageLoad } from './$types';

// The map is a client-only canvas, and worlds come from the engine API at runtime.
export const ssr = false;
export const prerender = false;

export const load: PageLoad = ({ params }) => {
	const seed = parseSeed(params.seed);
	if (seed === null) error(404, SEED_RULE);
	return { seed };
};
