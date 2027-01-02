<script lang="ts">
	import { untrack } from 'svelte';
	import { inYear, type History } from '#lib/data/history.ts';
	import { retell, type Retelling, type Story } from '#lib/data/stories.ts';
	import { loadSpot, type Town } from '#lib/data/world.ts';
	import type { MapRenderer } from '#lib/render/MapRenderer.ts';

	/** Tells a story: flies to where and when each of its chapters happened, and tells it there. Any touch of the map takes the view back. */
	let {
		story,
		seed,
		history,
		towns,
		renderer,
		year = $bindable(),
		close
	}: {
		story: Story;
		seed: number;
		history: History;
		/** By cell. */
		towns: Map<number, Town>;
		renderer: MapRenderer;
		year: number;
		close: () => void;
	} = $props();

	/** Seconds a year's turning takes at most, and a chapter: this, and a little for each letter. */
	const [TURN, REST, LETTER] = [2.5, 4, 0.055];
	/** Metres a pixel of one chapter after another: a town from near by, with its streets, and with the country around it. */
	const NEAR = [3, 1.2, 8];
	/** The chapter told: -1 the title, and after the last the tale. */
	let at = $state(-1);
	let paused = $state(false);
	const { chapters } = $derived(story);
	const chapter = $derived(chapters[at]);
	/** Better words, if there are any before the first chapter: never half in one voice and half in another. */
	let told = $state.raw<Retelling | null>(null);
	const text = $derived(
		chapter ? (told ? told.chapters[at] : chapter.text) : at < 0 ? story.hook : (told ?? story).tale
	);
	const step = (by: number) => (at = Math.min(chapters.length, Math.max(-1, at + by)));

	$effect(() => {
		void retell(story).then((better) => {
			if (untrack(() => at) < 0) told = better;
		});
	});

	// As it was before, once the story is over.
	$effect(() => {
		const { hour, season, passing } = renderer;
		renderer.passing = false;
		return () => {
			[renderer.hour, renderer.season] = [hour, season];
			renderer.passing = passing;
			renderer.drift(0);
		};
	});

	$effect(() => {
		const { cell, spot, wide, mood, year: to } = chapter ?? chapters[Math.max(0, at - 1)];
		let left = false;
		[renderer.hour, renderer.season] = [
			mood === 'night' ? 1 : mood === 'dusk' ? 0.5 : 0,
			mood === 'winter' ? 'winter' : 'summer'
		];
		void (spot ? loadSpot(seed, spot) : Promise.resolve([])).then(([x, y]) => {
			if (left || at === chapters.length) return;
			const { sites } = history.mesh;
			const town = towns.get(cell) ?? { x: sites[2 * cell], y: sites[2 * cell + 1] };
			if (x) renderer.stage(x, y, 0.4, 0.8 * at);
			else
				renderer.stage(
					town.x,
					town.y,
					wide ? 700_000 / Math.min(1000, innerWidth) : at < 0 ? 60 : NEAR[at % 3],
					wide ? 0 : 0.8 * at
				);
			renderer.drift(0.012);
		});
		const from = untrack(() => year);
		const began = performance.now();
		const timer = setInterval(() => {
			const part = Math.min(1, (performance.now() - began) / 1000 / TURN);
			const now = from + (to - from) * part * part * (3 - 2 * part);
			const { step, years } = history.doc;
			year = Math.min(years, Math.ceil(now / step) * step);
			if (part === 1) clearInterval(timer);
		}, 100);
		return () => {
			left = true;
			clearInterval(timer);
		};
	});

	$effect(() => {
		if (paused || at === chapters.length) return;
		const timer = setTimeout(() => step(1), 1000 * (REST + LETTER * text.length));
		return () => clearTimeout(timer);
	});
</script>

<svelte:window
	onkeydown={(e: KeyboardEvent) => {
		if (e.key === 'Escape') close();
		// On a button, the key presses that.
		if (e.key === ' ' && !(e.target as Element).closest('button')) paused = !paused;
	}}
/>
<section aria-label="Story: {story.title}" class:title={!chapter}>
	<div class="words" aria-live="polite">
		{#key at}
			<div class="said">
				{#if chapter}
					<h2>{chapter.title}</h2>
					<p class="when">
						{inYear(history, chapter.year)}
					</p>
				{:else if at < 0}
					<h1>{story.title}</h1>
				{/if}
				<p class:tale={at === chapters.length}>{text}</p>
				{#if told && at >= 0}<small>Retold by AI from this world's records</small>{/if}
			</div>
		{/key}
	</div>
	<nav>
		<button type="button" onclick={() => step(-1)} disabled={at < 0} aria-label="Back">
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" /></svg>
		</button>
		<button
			type="button"
			onclick={() => (paused = !paused)}
			disabled={at === chapters.length}
			aria-label={paused ? 'Go on' : 'Pause'}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d={paused ? 'M8 5v14l11-7Z' : 'M9 5v14M15 5v14'} />
			</svg>
		</button>
		<button
			type="button"
			onclick={() => step(1)}
			disabled={at === chapters.length}
			aria-label="Next"
		>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
		</button>
		<ol aria-hidden="true">
			{#each chapters as c, k (c)}<li class:told={k <= at}></li>{/each}
		</ol>
		<button type="button" class="end" onclick={close}>
			{at === chapters.length ? 'Look around' : 'Close'}
		</button>
	</nav>
</section>

<style>
	section {
		position: absolute;
		inset: auto 0 0;
		padding: 7rem max(1.1rem, calc(50% - 22rem)) 0.8rem;
		color: #f4ead2;
		text-shadow: 0 1px 6px rgb(0 0 0 / 0.7);
		background: linear-gradient(transparent, rgb(14 11 8 / 0.62) 45%, rgb(14 11 8 / 0.88));
		pointer-events: none;
	}
	.title {
		inset: 0;
		display: flex;
		flex-direction: column;
		background: radial-gradient(rgb(14 11 8 / 0.62), rgb(14 11 8 / 0.8));
	}
	.title .words {
		margin: auto;
		text-align: center;
	}
	nav {
		pointer-events: auto;
		display: flex;
		align-items: center;
		gap: 0.2rem;
		margin-top: 0.4rem;
	}
	.said {
		animation: rise 1.1s ease-out both;
	}
	@keyframes rise {
		from {
			opacity: 0;
			translate: 0 0.6rem;
		}
	}
	h1,
	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 600;
	}
	h1 {
		margin-bottom: 1rem;
		font-size: clamp(1.8rem, 7vw, 3.2rem);
		line-height: 1.1;
	}
	h2 {
		font-size: 1.35rem;
	}
	p {
		margin: 0;
		font-size: 1.12rem;
		line-height: 1.45;
	}
	small {
		font-size: 0.8rem;
		opacity: 0.6;
	}
	.when {
		margin-bottom: 0.35rem;
		font-size: 0.9rem;
		letter-spacing: 0.04em;
		opacity: 0.75;
	}
	.tale {
		font-size: 1.3rem;
		font-style: italic;
	}
	button {
		min-width: 2.75rem;
		height: 2.75rem;
		padding: 0 0.5rem;
		text-shadow: inherit;
	}
	button:disabled {
		opacity: 0.3;
	}
	.end {
		padding: 0 0.8rem;
	}
	svg {
		width: 1.6rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	ol {
		flex: 1;
		display: flex;
		gap: 0.3rem;
		margin: 0 0.6rem;
		padding: 0;
		list-style: none;
	}
	li {
		flex: 1;
		height: 2px;
		background: currentColor;
		opacity: 0.3;
		transition: opacity 0.6s;
	}
	.told {
		opacity: 1;
	}
	@media (prefers-reduced-motion: reduce) {
		.said {
			animation: none;
		}
	}
</style>
