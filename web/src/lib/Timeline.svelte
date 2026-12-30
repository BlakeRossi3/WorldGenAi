<script lang="ts">
	import type { WorldDocument } from '#lib/data/contract.ts';
	import { happenings, news, type Happening } from '#lib/data/chronicle.ts';
	import { AGES, count, dated, placeOf, yearAt, type History } from '#lib/data/history.ts';
	import { stories, type Story } from '#lib/data/stories.ts';
	import { cellOf, loadSpot, loadSummits, loadTowns, type Town } from '#lib/data/world.ts';
	import type { MapRenderer } from '#lib/render/MapRenderer.ts';
	import type { Way } from '#lib/data/atlas.ts';
	import type { Shown } from './shown.svelte.ts';
	import Atlas from './Atlas.svelte';
	import Card from './Card.svelte';
	import Chronicle from './Chronicle.svelte';
	import Family from './Family.svelte';
	import Film from './Film.svelte';
	import Place from './Place.svelte';
	import Tales from './Tales.svelte';

	let {
		world,
		history,
		renderer,
		fresh,
		atlas,
		year = $bindable(),
		cell = $bindable(),
		film = $bindable()
	}: {
		world: WorldDocument;
		history: History;
		renderer: MapRenderer;
		year: number;
		/** The cell asked about, or -1. */
		cell: number;
		/** Whether to begin with the stories. */
		fresh: boolean;
		/** What the atlas shows. */
		atlas: Shown;
		/** The story being told. */
		film: Story | null;
	} = $props();

	/** Seconds all of it takes to play. */
	const PACE = 90;
	let playing = $state(false);
	const { doc, ages, dawn } = $derived(history);
	const { sites } = $derived(world.mesh);
	const now = $derived(history.at(year));
	const marks = $derived(
		ages
			.map(
				(from) =>
					`linear-gradient(var(--ink), var(--ink)) ${100 * placeOf(history, from)}% 0 / 1px 100% no-repeat`
			)
			.join()
	);
	const age = $derived(ages.findLastIndex((from) => from <= year));
	const alive = $derived(now.people.reduce((sum, n) => sum + n, 0));
	let towns = $state.raw(new Map<number, Town>());
	$effect(() => {
		void loadTowns(world.seed).then(
			(all) => (towns = new Map(all.map((t) => [cellOf(world.mesh, t), t])))
		);
	});
	const names = $derived(new Map([...towns].map(([c, t]) => [c, t.name])));
	const all = $derived(happenings(history, history.first, names));
	const headline = $derived(news(all, ages, year));
	const warmth = $derived(doc.warmth[Math.floor(year / doc.frame)]);
	let summits = $state.raw<number[][]>([]);
	$effect(() => void loadSummits(world.seed).then((all) => (summits = all)));
	/** The realm whose chronicle is open, or -1. */
	let chronicle = $state(-1);
	/** The realm whose family tree is open, or -1. */
	let family = $state(-1);

	const great = $derived(towns.size ? stories(history, names) : []);
	let offered = $derived(fresh);
	const play = (story: Story) => {
		[playing, offered, cell, chronicle, family, atlas.open] = [false, false, -1, -1, -1, false];
		film = story;
	};

	/** Turns to a year, to the step history moves by. */
	const turn = (to: number) => {
		playing = false;
		year = Math.min(doc.years, Math.ceil(to / doc.step) * doc.step);
	};
	/** Goes to a place, right up to a spot if one is told, in `to` or the year shown. */
	async function go({ x, y, mpp, spot }: Way, to = year) {
		turn(to);
		// Out of the way, where they hide what there is to see.
		if (innerWidth < 900) [atlas.open, cell, chronicle, offered] = [false, -1, -1, false];
		const at = spot ? await loadSpot(world.seed, spot) : [];
		if (at.length) renderer.visit(at[0], at[1], spot!.startsWith('lakes') ? 4 : 0.3);
		else renderer.visit(x, y, mpp);
	}
	$effect(() => {
		renderer.covered = atlas.open && innerWidth < 900;
		if (atlas.open) [cell, chronicle, offered] = [-1, -1, false];
	});
	const middle = (cell: number) => ({ x: sites[2 * cell], y: sites[2 * cell + 1], mpp: 60 });

	$effect(() => renderer.tell(history, now));
	$effect(() => {
		if (!playing) return;
		let place = year === doc.years ? 0 : placeOf(history, year);
		let last = performance.now();
		const timer = setInterval(() => {
			const time = performance.now();
			place = Math.min(1, place + (time - last) / 1000 / PACE);
			last = time;
			year = yearAt(history, place);
			if (place === 1) playing = false;
		}, 100);
		return () => clearInterval(timer);
	});
</script>

{#if film}
	<Film
		story={film}
		seed={world.seed}
		{history}
		{towns}
		{renderer}
		bind:year
		close={() => (film = null)}
	/>
{:else if family >= 0}
	<Family {history} {now} realm={family} close={() => (family = -1)} />
{:else if chronicle >= 0}
	<Chronicle
		{history}
		{all}
		{now}
		realm={chronicle}
		close={() => (chronicle = -1)}
		visit={(h: Happening) => void go({ ...middle(h.cell), spot: h.spot }, h.year)}
	/>
{:else if cell >= 0 && !world.mesh.water[cell]}
	<Place
		{world}
		{history}
		{now}
		{cell}
		close={() => (cell = -1)}
		chronicle={(realm: number) => (chronicle = realm)}
		family={(realm: number) => (family = realm)}
		visit={(spot: string) => {
			void go({ ...middle(cell), spot });
			cell = -1; // out of the way
		}}
	/>
{:else if offered && great.length}
	<Card title="Stories of this world" label="Stories" close={() => (offered = false)}>
		<Tales stories={great} {play} />
	</Card>
{:else if atlas.open}
	<Atlas
		shown={atlas}
		{...{ world, history, now, towns, summits, all, great, go, turn, play }}
		chronicle={(realm: number) => (chronicle = realm)}
		family={(realm: number) => (family = realm)}
	/>
{/if}
<div class="time" class:film role="group" aria-label="Time">
	<button
		type="button"
		onclick={() => (playing = !playing)}
		aria-label={playing ? 'Pause' : 'Play'}
	>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d={playing ? 'M7 5h3v14H7ZM14 5h3v14h-3Z' : 'M8 5v14l11-7Z'} />
		</svg>
	</button>
	<div class="when">
		<p>
			<strong>
				{#if year > dawn}Year {(year - dawn).toLocaleString('en-US')}{:else}{(
						dawn - year
					).toLocaleString('en-US')} years before the realms{/if}
			</strong>
			<span>
				{AGES[age].age}{#if Math.abs(warmth) > 0.4}, {warmth < 0 ? 'cold' : 'warm'} years{/if} · {count(
					alive
				)}<i>&nbsp;people</i>
			</span>
		</p>
		<input
			type="range"
			min="0"
			max="1"
			step="0.0005"
			value={placeOf(history, year)}
			oninput={(e) => {
				playing = false;
				year = yearAt(history, e.currentTarget.valueAsNumber);
			}}
			style:--ages={marks}
			aria-label="Year"
			aria-valuetext="Year {dated(history, year)}, {AGES[age].age}"
		/>
		<button
			type="button"
			class="news"
			onclick={() => {
				if (!atlas.open) atlas.tab = 'Now';
				atlas.open = !atlas.open;
			}}
			aria-label="What is happening: {headline}"
		>
			{headline || 'What is happening'}
		</button>
	</div>
</div>

<style>
	.film {
		visibility: hidden;
	}
	.time {
		position: absolute;
		color: var(--ink);
		background: rgb(239 227 200 / 0.94);
		border: 1px solid var(--ink-faded);
		box-shadow: 0 2px 10px rgb(59 47 36 / 0.15);
	}
	p {
		margin: 0;
	}
	.time {
		left: 0.75rem;
		right: 0.75rem;
		bottom: 0.75rem;
		max-width: 60rem;
		margin-inline: auto;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.5rem 0.9rem 0.4rem 0.6rem;
	}
	.time > button {
		flex: none;
		width: 2.75rem;
		height: 2.75rem;
		padding: 0;
		color: var(--parchment);
		background: var(--accent);
		border: 0;
		border-radius: 50%;
		cursor: pointer;
	}
	.time svg {
		width: 1.75rem;
		fill: currentColor;
		vertical-align: middle;
	}
	.when {
		flex: 1;
		min-width: 0;
	}
	.when p {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0 0.75rem;
		font-size: 0.95rem;
	}
	.when strong {
		font-family: var(--font-display);
		font-variant-numeric: tabular-nums;
	}
	.news {
		display: block;
		width: 100%;
		height: 1.5em;
		padding: 0;
		font: inherit;
		font-size: 0.95rem;
		text-align: left;
		color: inherit;
		background: none;
		border: 0;
		cursor: pointer;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-style: italic;
	}
	input {
		display: block;
		width: 100%;
		height: 1.75rem;
		margin: 0;
		appearance: none;
		background: transparent;
		cursor: pointer;
		touch-action: none;
	}
	/* A ruled line with a mark where each age begins. */
	input::-webkit-slider-runnable-track {
		height: 0.7rem;
		border-bottom: 2px solid var(--ink);
		background: var(--ages);
	}
	input::-moz-range-track {
		height: 0.7rem;
		border-bottom: 2px solid var(--ink);
		background: var(--ages);
	}
	input::-webkit-slider-thumb {
		appearance: none;
		width: 1.1rem;
		height: 1.1rem;
		margin-top: 0.1rem;
		border: 2px solid var(--parchment);
		border-radius: 50%;
		background: var(--accent);
	}
	input::-moz-range-thumb {
		width: 0.9rem;
		height: 0.9rem;
		border: 2px solid var(--parchment);
		border-radius: 50%;
		background: var(--accent);
	}
	.when i {
		font-style: normal;
	}
	@media (max-width: 640px) {
		.when i {
			display: none;
		}
		.when span,
		.news {
			font-size: 0.85rem;
		}
	}
</style>
