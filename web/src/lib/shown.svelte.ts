import { MediaQuery } from 'svelte/reactivity';
import type { About } from '#lib/data/chronicle.ts';
import { keep, kept } from '#lib/data/kept.ts';
import type { Season } from '#lib/render/seasons.ts';

export const TABS = ['Now', 'Stories', 'Nations', 'Cities', 'History', 'Sights'] as const;

/** What the sheet can show: `here` says where one has just come to. */
export type Page =
	| { kind: 'atlas' | 'look' | 'menu' }
	| { kind: 'place'; cell: number }
	| { kind: 'chronicle' | 'family'; realm: number }
	| { kind: 'here'; title: string; text: string; cell: number };

/** How much of a phone's screen the sheet takes. */
export type Size = 'peek' | 'half' | 'full';

/** A phone held upright: the sheet comes from below, not at the side. */
export const phone = new MediaQuery('(max-width: 900px) and (orientation: portrait)', false);

/** How many pixels of the map the search above and the time below take, and a rem: --top and --bar of app.css. */
export function bars() {
	const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
	const [top, below] = phone.current ? [6.6, 6] : [3.9, 4.1];
	return { top: top * rem, below: below * rem, rem };
}

/** All that is shown over the map, and how; the page keeps it, so that everything opens where it was left. */
export class Shown {
	/** The page in the sheet, after those that led to it; empty when it is closed. */
	pages = $state.raw<Page[]>([]);
	size = $state<Size>('half');
	readonly page = $derived(this.pages.at(-1));
	/** Whether everything but the map is hidden; remembered. */
	bare = $state(kept('bare', false));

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

	/** 0 day, 0.5 dusk, 1 night, 1.5 dawn; and whether the day goes by itself. */
	hour = $state(0);
	passing = $state(false);
	season = $state<Season>('summer');
	names = $state(true);
	borders = $state(true);
	cells = $state(false);
	/** Whether to draw less, to save a phone's battery. */
	saving = $state(kept('saving', false));

	/** Opens a page after the one shown, or in place of all. */
	open(page: Page, size: Size = 'half', after = false): void {
		this.pages = after ? [...this.pages, page] : [page];
		this.size = size;
	}
	/** Opens one of the pages that have a button of their own, or closes it. */
	toggle(kind: 'look' | 'menu'): void {
		if (this.page?.kind === kind) this.close();
		else this.open({ kind });
	}
	/** Goes back to the page before, or to the one that many deep. */
	back(to = this.pages.length - 1): void {
		this.pages = this.pages.slice(0, to);
		if (this.size === 'peek') this.size = 'half';
	}
	close(): void {
		this.pages = [];
	}
	/** Hides all but the map, or brings it back. */
	strip(on: boolean): void {
		keep('bare', (this.bare = on));
	}
	save(on: boolean): void {
		keep('saving', (this.saving = on));
	}
}
