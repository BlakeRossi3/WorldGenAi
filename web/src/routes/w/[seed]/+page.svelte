<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { WorldDocument } from '#lib/data/contract.ts';
	import { loadHistory, type History } from '#lib/data/history.ts';
	import { visited } from '#lib/data/kept.ts';
	import { cellOf, loadTowns, loadWorld, type Town } from '#lib/data/world.ts';
	import type { MapRenderer, View } from '#lib/render/MapRenderer.ts';
	import { bars, phone, Shown } from '#lib/shown.svelte.ts';
	import Explorer from '#lib/Explorer.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// Loaded here, not in +page.ts, so the page shows a spinner, then the map or a friendly error (WEB-001).
	let world = $derived(loadWorld(data.seed));
	let explorer = $state<{ fight: (war: number) => void }>();
	let renderer = $state<MapRenderer>();
	let charted = $state(false);
	let history = $state.raw<History | null>(null);
	let towns = $state.raw(new Map<number, Town>()); // by cell
	let lost = $state(false);
	let year = $state(0);
	let kind = $state(''); // of world, such as great continent
	// three.js is loaded lazily so the landing page stays light, but beside the world, not after it.
	const engine = import('#lib/render/MapRenderer.ts');
	const shown = new Shown();
	let waiting = $state(false); // for what there is to see here

	$effect(() => {
		let since = 0;
		const watch = setInterval(() => {
			since = renderer && !renderer.settled ? since + 1 : 0;
			waiting = charted && since > 2;
		}, 400);
		return () => clearInterval(watch);
	});

	$effect(() => {
		if (!renderer || !charted) return;
		[renderer.hour, renderer.season] = [shown.hour, shown.season];
		renderer.passing = shown.passing;
		[renderer.names, renderer.saving] = [shown.names, shown.saving];
		renderer.mark(shown.borders, shown.cells);
	});

	// The view and the year (but for the last) live in the address, so a link or a reload comes back to the same spot.
	let remember = 0;
	let view = $state.raw<View>();
	$effect(() => {
		void page.state; // going back brings an old address back too
		if (!view) return;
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
			() =>
				location.pathname === page.url.pathname && // not once on the way out, or it would call that off
				void goto(resolve(`w/${data.seed}${hash}`), {
					shallow: true,
					replace: true,
					state: page.state,
					persistState: true
				}),
			400
		);
	});
	function remembered(): number[] | null {
		const view = location.hash.slice(1).split(',').map(Number);
		return [5, 6].includes(view.length) && view.every(Number.isFinite) && view[2] > 0 ? view : null;
	}

	/** On a phone the whole map would be a strip across the middle: begin with its land as tall as the room between the bars. */
	function upright({ map, mesh: { sites, water } }: WorldDocument): View {
		const land = [...water.keys()].filter((c) => !water[c]);
		const down = land.map((c) => sites[2 * c + 1]);
		const [north, south] = [Math.min(...down), Math.max(...down)];
		const x = land.reduce((sum, c) => sum + sites[2 * c], 0) / land.length;
		const { top, below } = bars();
		const units = (south - north) / (innerHeight - top - below);
		const y = (north + south + units * (below - top)) / 2;
		return [x, y, units * map.kilometresPerUnit * 1000, 0, 0];
	}

	function map(world: WorldDocument): Attachment<HTMLDivElement> {
		return (host) => {
			let current: MapRenderer | undefined;
			let disposed = false;
			const start = remembered();
			// Nothing was linked to: begin with the stories of this world, where they leave room for it.
			if (!start && !phone.current && innerHeight > 600) {
				shown.tab = 'Stories';
				shown.open({ kind: 'atlas' });
			}
			visited(data.seed, world.map.archetype);
			kind = world.map.archetype.replaceAll('-', ' ');
			// A server takes a while to wake, and falls asleep when no one asks; one alone can't send all the tiles that a zoom needs (D-103).
			const ready = () => fetch(`/api/worlds/${world.seed}/ready`).catch(() => {});
			const wake = () => {
				if (!document.hidden) void ready().then(() => Promise.all([ready(), ready(), ready()]));
			};
			wake();
			const awake = setInterval(wake, 120_000);
			document.addEventListener('visibilitychange', wake);
			void loadHistory(world.seed, world.mesh).then((all) => {
				if (disposed) return;
				lost = !all;
				if (!all) return;
				year = Math.min(all.doc.years, Math.max(0, start?.[5] ?? all.doc.years));
				history = all;
			});
			void loadTowns(world.seed).then((all) => {
				if (!disposed) towns = new Map(all.toReversed().map((t) => [cellOf(world.mesh, t), t])); // the greatest of a cell stays
			});
			// A tap, not a drag, asks about a place.
			let down = [0, 0];
			host.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
			host.addEventListener('click', (e) => {
				if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
				if (shown.bare) return;
				const war = current?.warAt(e.offsetX, e.offsetY) ?? -1;
				if (war >= 0 && explorer) return explorer.fight(war);
				const cell = current?.cellAt(e.offsetX, e.offsetY) ?? -1;
				if (cell < 0 || world.mesh.water[cell]) shown.close();
				else shown.open({ kind: 'place', cell }, phone.current ? 'peek' : 'half');
			});
			void engine.then(async ({ MapRenderer }) => {
				if (disposed) return;
				renderer = current = new MapRenderer();
				await current.mount(
					host,
					world,
					start ? (start.slice(0, 5) as View) : phone.current ? upright(world) : null,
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
				towns = new Map();
				shown.close();
			};
		};
	}
</script>

<svelte:head>
	<title>World {data.seed}{kind && ` · ${kind}`} · Chronicler</title>
</svelte:head>

<div class="world">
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
		{#if !charted}
			{@render charting()}
		{:else if history && renderer}
			<Explorer
				bind:this={explorer}
				seed={data.seed}
				world={doc}
				{history}
				{towns}
				{renderer}
				{shown}
				{view}
				{waiting}
				bind:year
			/>
		{:else}
			<p class="pill" role="status">
				{lost ? 'Its history could not be told. Reload to try again.' : 'Reading its history…'}
			</p>
		{/if}
	{:catch failure}
		<div class="status" role="alert">
			<p>{failure instanceof Error ? failure.message : 'This world could not be drawn.'}</p>
			<button type="button" onclick={() => location.reload()}>Try again</button>
		</div>
	{/await}
	{#if !history}
		<header class="paper"><a href={resolve('/')}>Chronicler</a></header>
	{/if}
</div>

<style>
	.world {
		position: fixed;
		inset: 0;
		background: var(--sea);
	}
	.map {
		position: absolute;
		inset: 0;
		touch-action: none;
		overflow: hidden;
		outline-offset: -3px;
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
	header {
		position: absolute;
		top: calc(0.6rem + env(safe-area-inset-top));
		left: max(0.75rem, env(safe-area-inset-left));
	}
	header a {
		display: block;
		padding: 0.7rem 1rem;
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--ink);
		text-decoration: none;
	}
	.status button {
		min-height: 2.75rem;
		padding: 0 1.4rem;
		color: var(--parchment);
		background: var(--accent);
		border-radius: 1.2rem;
	}
</style>
