<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import type { MapRenderer } from '#lib/render/MapRenderer.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let host: HTMLDivElement;
	let renderer: MapRenderer | undefined;
	let showMesh = $state(false);

	$effect(() => renderer?.setMeshVisible(showMesh));

	$effect(() => {
		const world = data.world;
		const current = { renderer: undefined as MapRenderer | undefined, disposed: false };
		// Pixi is loaded lazily so the landing page stays light.
		void import('#lib/render/MapRenderer.ts').then(({ MapRenderer }) => {
			if (current.disposed) return;
			renderer = current.renderer = new MapRenderer();
			return current.renderer.mount(
				host,
				world,
				untrack(() => showMesh)
			);
		});
		return () => {
			current.disposed = true;
			current.renderer?.destroy();
		};
	});
</script>

<svelte:head>
	<title>World {data.seed} · Chronicler</title>
</svelte:head>

<div class="world">
	<div class="map" bind:this={host} data-testid="map"></div>
	<header>
		<a href={resolve('/')} class="home">Chronicler</a>
		<span class="seed">World {data.seed}</span>
		<span class="archetype">{data.world.map.archetype.replaceAll('-', ' ')}</span>
		<span class="meta">
			{data.world.mesh.cellCount.toLocaleString()} cells · engine {data.world.engineVersion}
		</span>
		<button type="button" onclick={() => renderer?.fit()}>Fit</button>
		<label class="toggle"><input type="checkbox" bind:checked={showMesh} /> Cells</label>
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
	header {
		position: absolute;
		top: 0.75rem;
		left: 0.75rem;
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
