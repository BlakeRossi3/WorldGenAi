<script lang="ts">
	import { untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { resolve } from '$app/paths';
	import type { WorldDocument } from '#lib/data/contract.ts';
	import { loadWorld } from '#lib/data/world.ts';
	import type { MapRenderer } from '#lib/render/MapRenderer.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// Loaded here, not in +page.ts, so the page shows a spinner, then the map or a friendly error (WEB-001).
	let world = $derived(loadWorld(data.seed));
	let renderer = $state<MapRenderer>();
	let showMesh = $state(false);

	$effect(() => renderer?.setMeshVisible(showMesh));

	function map(world: WorldDocument): Attachment<HTMLDivElement> {
		return (host) => {
			let current: MapRenderer | undefined;
			let disposed = false;
			// Pixi is loaded lazily so the landing page stays light.
			void import('#lib/render/MapRenderer.ts').then(({ MapRenderer }) => {
				if (disposed) return;
				renderer = current = new MapRenderer();
				return current.mount(
					host,
					world,
					untrack(() => showMesh)
				);
			});
			return () => {
				disposed = true;
				current?.destroy();
				renderer = undefined;
			};
		};
	}
</script>

<svelte:head>
	<title>World {data.seed} · Chronicler</title>
</svelte:head>

<div class="world">
	{#await world}
		<div class="status" role="status">
			<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="18" /></svg>
			<p>Charting world {data.seed}…</p>
		</div>
	{:then doc}
		<div class="map" {@attach map(doc)} data-testid="map"></div>
	{:catch failure}
		<div class="status" role="alert">
			<p>{failure instanceof Error ? failure.message : 'This world could not be drawn.'}</p>
			<button type="button" onclick={() => location.reload()}>Try again</button>
		</div>
	{/await}
	<header>
		<a href={resolve('/')} class="home">Chronicler</a>
		<span class="seed">World {data.seed}</span>
		{#await world then doc}
			<span class="archetype">{doc.map.archetype.replaceAll('-', ' ')}</span>
			<span class="meta">
				{doc.mesh.cellCount.toLocaleString()} cells · engine {doc.engineVersion}
			</span>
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
	.map {
		position: absolute;
		inset: 0;
		touch-action: none;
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
	svg {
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
		svg {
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
	/* Phones: one line, the essentials, controls big enough to tap. */
	@media (max-width: 640px) {
		header {
			top: 0.5rem;
			left: 0.5rem;
			gap: 0.75rem;
			padding: 0.35rem 0.6rem;
		}
		.meta,
		.archetype {
			display: none;
		}
		button,
		.toggle {
			min-height: 2rem;
		}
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
