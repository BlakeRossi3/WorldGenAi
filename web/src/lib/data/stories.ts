import type { History } from './history.ts';
import { PLOTS } from './plots.ts';
import { teller, type Chapter, type Land } from './telling.ts';

/** One of the few great stories of a world (WEB-STORY, D-098): all of it happened there. */
export interface Story {
	title: string;
	hook: string;
	chapters: Chapter[];
	/** What people tell of it since: here, and nowhere else, there is magic. */
	tale: string;
}

/** What a story says in better words: a text for each chapter, and the tale. */
export interface Retelling {
	chapters: string[];
	tale: string;
}

/** A story as Claude retells it, if whoever runs the server gave it a key (D-118); null to tell it as it is. */
export async function retell({ title, hook, chapters, tale }: Story): Promise<Retelling | null> {
	const facts = {
		title,
		hook,
		chapters: chapters.map(({ title, text }) => ({ title, text })),
		tale
	};
	const headers = { 'content-type': 'application/json' };
	const asked = { method: 'POST', headers, body: JSON.stringify(facts) };
	const response = await fetch('/api/retell', asked).catch(() => null);
	const told = response?.status === 200 ? ((await response.json()) as Retelling) : null;
	return told?.chapters.length === chapters.length ? told : null;
}

/** How many stories a world has at most. */
const MOST = 5;

/** The greatest stories of a world, each of another kind and about other realms. `towns`: their names, by cell. */
export function stories(land: Land, history: History, towns: Map<number, string>): Story[] {
	const t = teller(land, history, towns);
	const found = PLOTS.flatMap((plot, kind) => plot(t).map((one) => ({ ...one, kind })));
	const out: typeof found = [];
	for (const one of found.sort((a, b) => b.weight - a.weight))
		if (
			out.length < MOST &&
			!out.some((o) => o.kind === one.kind || o.realms.some((r) => one.realms.includes(r)))
		)
			out.push(one);
	return out.map(({ tell }) => {
		const story = tell();
		const chapters = story.chapters.filter((c) => !!c);
		const last = chapters.at(-1)!.year;
		for (const c of chapters) c.year = Math.min(c.year, last);
		return { ...story, chapters: chapters.sort((a, b) => a.year - b.year) };
	});
}
