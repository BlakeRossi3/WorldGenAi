<script lang="ts">
	import { untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { WorldDocument } from '#lib/data/contract.ts';
	import { loadHistory, type History } from '#lib/data/history.ts';
	import { loadWorld } from '#lib/data/world.ts';
	import type { MapRenderer, View } from '#lib/render/MapRenderer.ts';
	import type { Season } from '#lib/render/seasons.ts';
	import type { Story } from '#lib/data/stories.ts';
	import { Shown } from '#lib/shown.svelte.ts';
	import Timeline from '#lib/Timeline.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// Loaded here, not in +page.ts, so the page shows a spinner, then the map or a friendly error (WEB-001).
	let world = $derived(loadWorld(data.seed));
	let renderer = $state<MapRenderer>();
	let charted = $state(false);
	let showMesh = $state(false);
	let bearing = $state(0);
	let pitch = $state(0);
	let hour = $state(0); // 0 day, 0.5 dusk, 1 night
	const seasons: Season[] = ['summer', 'autumn', 'winter', 'spring'];
	let season = $state(0);
	const next = $derived((season + 1) % 4);
	let history = $state.raw<History | null>(null);
	let year = $state(0);
	let cell = $state(-1); // the one asked about
	let film = $state.raw<Story | null>(null);
	// three.js is loaded lazily so the landing page stays light, but beside the world, not after it.
	const engine = import('#lib/render/MapRenderer.ts');
	const atlas = new Shown();
	let fresh = $state(false); // no place was linked to
	let waiting = $state(false); // for what there is to see here

	$effect(() => {
		let since = 0;
		const watch = setInterval(() => {
			since = renderer && !renderer.settled ? since + 1 : 0;
			waiting = charted && since > 2;
		}, 400);
		return () => clearInterval(watch);
	});

	$effect(() => renderer?.setMeshVisible(showMesh));
	$effect(() => {
		if (renderer) [renderer.hour, renderer.season] = [hour, seasons[season]];
	});

	// The view and the year (but for the last) live in the address, so a link or a reload comes back to the same spot.
	let remember = 0;
	let view = $state.raw<View>();
	$effect(() => {
		if (!view) return;
		[pitch, bearing] = [Math.round(view[3]), Math.round(view[4])];
		const [x, y, mpp] = view;
		const hash: `#${string}` = `#${[
			x.toFixed(3),
			y.toFixed(3),
			+mpp.toPrecision(3),
			Math.round(view[3]),
			Math.round(view[4]),
			...(history && year < history.doc.years ? [year] : [])
		].join()}`;
		if (hash === location.hash) return;
		clearTimeout(remember);
		remember = window.setTimeout(
			() => void goto(resolve(`w/${data.seed}${hash}`), { shallow: true, replace: true }),
			400
		);
	});
	function remembered(): number[] | null {
		const view = location.hash.slice(1).split(',').map(Number);
		return [5, 6].includes(view.length) && view.every(Number.isFinite) && view[2] > 0 ? view : null;
	}

	function map(world: WorldDocument): Attachment<HTMLDivElement> {
		return (host) => {
			let current: MapRenderer | undefined;
			let disposed = false;
			const start = remembered();
			fresh = !start;
			// A server takes a while to wake, and falls asleep when no one asks; one alone can't send all the tiles that a zoom needs (D-103).
			const ready = () => fetch(`/api/worlds/${world.seed}/ready`).catch(() => {});
			const wake = () => {
				if (!document.hidden) void ready().then(() => Promise.all([ready(), ready(), ready()]));
			};
			wake();
			const awake = setInterval(wake, 120_000);
			document.addEventListener('visibilitychange', wake);
			void loadHistory(world.seed, world.mesh).then((all) => {
				if (disposed || !all) return;
				year = Math.min(all.doc.years, Math.max(0, start?.[5] ?? all.doc.years));
				history = all;
			});
			// A tap, not a drag, asks about a place.
			let down = [0, 0];
			host.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
			host.addEventListener('click', (e) => {
				if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 8)
					cell = current?.cellAt(e.offsetX, e.offsetY) ?? -1;
			});
			void engine.then(async ({ MapRenderer }) => {
				if (disposed) return;
				renderer = current = new MapRenderer();
				await current.mount(
					host,
					world,
					untrack(() => showMesh),
					start ? (start.slice(0, 5) as View) : null,
					(now) => (view = now)
				);
				charted = true;
			});
			return () => {
				disposed = true;
				clearTimeout(remember);
				clearInterval(awake);
				document.removeEventListener('visibilitychange', wake);
				current?.destroy();
				renderer = undefined;
				charted = false;
				view = undefined;
				history = null;
				cell = -1;
			};
		};
	}
</script>

<svelte:head>
	<title>World {data.seed} · Chronicler</title>
</svelte:head>

<div class="world" class:film>
	{#snippet charting()}
		<div class="status" role="status">
			<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="18" /></svg>
			<p>Charting world {data.seed}…</p>
		</div>
	{/snippet}
	{#await world}
		{@render charting()}
	{:then doc}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (the map takes the arrow keys) -->
		<div
			class="map"
			role="application"
			aria-label="Map of world {data.seed}"
			tabindex="0"
			{@attach map(doc)}
			data-testid="map"
		></div>
		{#if !charted}{@render charting()}{/if}
		{#if history && renderer && charted}
			<Timeline world={doc} {history} {renderer} {fresh} {atlas} bind:year bind:cell bind:film />
		{/if}
		<div class="view">
			<button
				type="button"
				onclick={() => (hour = (hour + 0.5) % 1.5)}
				aria-label={['Dusk', 'Night', 'Day'][hour * 2]}
			>
				<svg class="hour" viewBox="0 0 24 24" aria-hidden="true">
					{#if hour === 0}
						<path d="M6 15a6 6 0 0 1 12 0M2 15h20M7 19h10M12 3v3M4 7l2 2M20 7l-2 2" />
					{:else if hour === 0.5}
						<path d="M19 15A8 8 0 0 1 9 5a8 8 0 1 0 10 10Z" />
					{:else}
						<circle cx="12" cy="12" r="4.5" />
						<path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />
					{/if}
				</svg>
			</button>
			<button type="button" onclick={() => (season = next)} aria-label={seasons[next]}>
				<svg class="hour" viewBox="0 0 24 24" aria-hidden="true">
					{#if next === 0}
						<path d="M12 21V9M12 13C6 13 5 9 5 6c5 0 7 3 7 7ZM12 16c5 0 7-3 7-7-5 0-7 3-7 7Z" />
					{:else if next === 1}
						<path d="M5 20 9 15M9 15C4 8 11 4 20 4c0 9-4 16-11 11ZM9 15l7-7" />
					{:else if next === 2}
						<path
							d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"
						/>
					{:else}
						<circle cx="12" cy="12" r="2" />
						<path
							d="M12 10c-3-3-2-6 0-7 2 1 3 4 0 7M12 14c-3 3-2 6 0 7 2-1 3-4 0-7M10 12c-3-3-6-2-7 0 1 2 4 3 7 0M14 12c3-3 6-2 7 0-1 2-4 3-7 0"
						/>
					{/if}
				</svg>
			</button>
			<button type="button" onclick={() => renderer?.north()} aria-label="Turn north up">
				<svg class="needle" viewBox="0 0 24 24" style:rotate="{-bearing}deg" aria-hidden="true">
					<path d="M12 2 16 12H8Z" /><path class="south" d="M12 22 16 12H8Z" />
				</svg>
			</button>
			<button type="button" onclick={() => renderer?.tilt()} aria-pressed={pitch > 5}>
				{pitch > 5 ? '2D' : '3D'}
			</button>
		</div>
	{:catch failure}
		<div class="status" role="alert">
			<p>{failure instanceof Error ? failure.message : 'This world could not be drawn.'}</p>
			<button type="button" onclick={() => location.reload()}>Try again</button>
		</div>
	{/await}
	{#if waiting}
		<p class="waiting" role="status">Loading the land here…</p>
	{/if}
	<header>
		<a href={resolve('/')} class="home">Chronicler</a>
		<span class="seed">World {data.seed}</span>
		{#await world then doc}
			<span class="archetype">{doc.map.archetype.replaceAll('-', ' ')}</span>
			<span class="meta">
				{doc.mesh.cellCount.toLocaleString()} cells · engine {doc.engineVersion}
			</span>
			{#if history}
				<button type="button" class="explore" onclick={() => (atlas.open = !atlas.open)}>
					Explore
				</button>
			{/if}
			<button type="button" onclick={() => renderer?.fit()}>Fit</button>
			<label class="toggle"><input type="checkbox" bind:checked={showMesh} /> Cells</label>
		{:catch}
			<!-- shown in the middle of the page -->
		{/await}
	</header>
</div>

<style>
	.world {
		position: fixed;
		inset: 0;
		background: var(--sea);
	}
	.film > :is(.view, header) {
		display: none;
	}
	.map {
		position: absolute;
		inset: 0;
		touch-action: none;
		overflow: hidden;
		outline: none;
	}
	.waiting {
		position: absolute;
		left: 50%;
		bottom: 8rem; /* above the time bar */
		translate: -50%;
		margin: 0;
		padding: 0.35rem 1rem;
		background: rgb(239 227 200 / 0.92);
		box-shadow: 0 2px 10px rgb(59 47 36 / 0.15);
		animation: waiting 1.6s ease-in-out infinite alternate;
	}
	@keyframes waiting {
		to {
			opacity: 0.55;
		}
	}
	.view {
		position: absolute;
		right: 0.75rem;
		bottom: 7.5rem; /* above the time bar */
		display: grid;
		gap: 0.5rem;
	}
	.view button {
		width: 2.75rem;
		height: 2.75rem;
		padding: 0;
		display: grid;
		place-items: center;
		font-family: var(--font-display);
		font-size: 1rem;
		background: rgb(239 227 200 / 0.92);
		box-shadow: 0 2px 10px rgb(59 47 36 / 0.15);
	}
	.needle {
		width: 1.75rem;
		fill: var(--ink);
	}
	.hour {
		width: 1.5rem;
		fill: none;
		stroke: var(--ink);
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.needle .south {
		fill: none;
		stroke: var(--ink-faded);
	}
	.status {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 1rem;
		padding: 2rem;
		text-align: center;
		background:
			radial-gradient(ellipse at center, transparent 55%, rgb(120 90 50 / 0.25)), var(--parchment);
		font-family: var(--font-display);
		color: var(--ink);
	}
	.status p {
		margin: 0;
		max-width: 28rem;
	}
	/* An ink ring drawn and redrawn, as if by a pen. */
	.status svg {
		width: 3rem;
		fill: none;
		stroke: var(--ink);
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-dasharray: 113;
		animation: ink 1.6s ease-in-out infinite;
	}
	@keyframes ink {
		from {
			stroke-dashoffset: 113;
			transform: rotate(0);
		}
		to {
			stroke-dashoffset: -113;
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.status svg {
			animation-duration: 6s;
		}
	}
	header {
		position: absolute;
		top: 0.75rem;
		left: 0.75rem;
		right: 0.75rem;
		width: fit-content;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem 1rem;
		padding: 0.5rem 0.9rem;
		background: rgb(239 227 200 / 0.92);
		border: 1px solid var(--ink-faded);
		box-shadow: 0 2px 10px rgb(59 47 36 / 0.15);
		font-family: var(--font-ui);
		font-size: 0.8rem;
	}
	/* Phones and tablets: one line, the essentials, controls big enough to tap. */
	@media (max-width: 900px) {
		header {
			top: 0.5rem;
			left: 0.5rem;
			gap: 0.75rem;
			padding: 0.35rem 0.6rem;
		}
		.meta,
		.archetype,
		header .toggle {
			display: none;
		}
		button {
			min-height: 2rem;
		}
	}
	@media (max-width: 480px) {
		.seed {
			display: none; /* the address has it */
		}
	}
	.explore {
		color: var(--parchment);
		background: var(--accent);
		border-color: var(--accent);
	}
	.home {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 1rem;
		letter-spacing: 0.08em;
		color: var(--ink);
		text-decoration: none;
	}
	.seed {
		font-family: var(--font-display);
	}
	.meta {
		color: var(--ink-faded);
	}
	.archetype {
		font-style: italic;
		text-transform: capitalize;
	}
	.toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		cursor: pointer;
	}
	button {
		font: inherit;
		padding: 0.15rem 0.6rem;
		color: var(--ink);
		background: transparent;
		border: 1px solid var(--ink-faded);
		cursor: pointer;
	}
</style>
