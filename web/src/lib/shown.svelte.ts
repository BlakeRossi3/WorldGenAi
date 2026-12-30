import type { About } from '#lib/data/chronicle.ts';

export const TABS = ['Now', 'Nations', 'Cities', 'History', 'Sights'] as const;

/** What the atlas shows; the page keeps it, so that it opens where it was left. */
export class Shown {
	open = $state(false);
	tab = $state<(typeof TABS)[number]>('Now');
	query = $state('');
	/** How each list is sorted. */
	nations = $state('people');
	cities = $state('people');
	/** Whether nations that fell are listed too. */
	past = $state(false);
	/** What the history is told of, '' for all; and of which nation, or -1. */
	about = $state<About | ''>('');
	realm = $state(-1);
	/** Whether only what mattered most is told, and whether the latest comes first. */
	main = $state(true);
	latest = $state(true);
	sight = $state('');
	/** How far down it was scrolled. */
	top = 0;
}
