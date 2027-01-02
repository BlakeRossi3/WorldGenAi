<script lang="ts">
	import type { MapRenderer, View } from '#lib/render/MapRenderer.ts';
	import type { Shown } from './shown.svelte.ts';

	/** The round buttons at the right, for the view; only the eye when all else is hidden. */
	let {
		shown,
		view,
		renderer,
		back
	}: {
		shown: Shown;
		view: View | undefined;
		renderer: MapRenderer;
		/** Goes back to where one was, if one has come from somewhere. */
		back?: () => void;
	} = $props();
	const tilted = $derived(!!view && view[3] > 5);
</script>

<div class="view">
	{#if !shown.bare}
		{#if back}
			<button type="button" class="paper" onclick={back} aria-label="Back to where you were">
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M9 6 4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3" />
				</svg>
			</button>
		{/if}
		{#if view && Math.round(view[4]) % 360}
			<button
				type="button"
				class="paper"
				onclick={() => renderer.north()}
				aria-label="Turn north up"
			>
				<svg class="needle" viewBox="0 0 24 24" style:rotate="{-view[4]}deg" aria-hidden="true">
					<path d="M12 2 16 12H8Z" /><path class="south" d="M12 22 16 12H8Z" />
				</svg>
			</button>
		{/if}
		<button
			type="button"
			class="paper"
			onclick={() => shown.toggle('look')}
			aria-label="How it looks: light, season, names"
			aria-expanded={shown.page?.kind === 'look'}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<circle cx="12" cy="12" r="4.2" />
				<path
					d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2 2M16.7 16.7l2 2M18.7 5.3l-2 2M7.3 16.7l-2 2"
				/>
			</svg>
		</button>
		<button
			type="button"
			class="paper"
			onclick={() => renderer.tilt()}
			aria-label={tilted ? 'Look straight down' : 'Look across the land'}
		>
			{tilted ? '2D' : '3D'}
		</button>
		<button type="button" class="paper" onclick={() => renderer.fit()} aria-label="The whole map">
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
			</svg>
		</button>
	{/if}
	<button
		type="button"
		class="paper"
		onclick={() => shown.strip(!shown.bare)}
		aria-label={shown.bare ? 'Show everything' : 'Only the map'}
	>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d="M2.5 12q9.5-13 19 0-9.5 13-19 0Z" /><circle cx="12" cy="12" r="2.8" />
			{#if !shown.bare}<path d="m4.5 20 15-16" />{/if}
		</svg>
	</button>
</div>

<style>
	.view {
		position: absolute;
		z-index: 1;
		right: 0.75rem;
		bottom: calc(var(--bar) + 0.75rem);
		display: grid;
		gap: 0.5rem;
	}
	button {
		width: 2.9rem;
		height: 2.9rem;
		padding: 0;
		font: 0.8333rem var(--font-display);
		border-radius: 50%;
	}
	[aria-expanded='true'] {
		color: var(--accent);
		border-color: var(--accent);
	}
	svg {
		width: 1.5rem;
		vertical-align: middle;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.needle {
		fill: currentColor;
	}
	.south {
		fill: none;
	}
	@media (max-width: 900px) and (orientation: portrait) {
		.view {
			right: 0.6rem;
			bottom: calc(var(--bar) + var(--sheet, 0px) + 0.6rem);
			/* A second column at the left of the first, where a low screen has no room for all below the lists. */
			display: flex;
			flex-flow: column wrap-reverse;
			justify-content: flex-end;
			max-height: calc(100dvh - var(--top) - var(--bar) - var(--sheet, 0px) - 0.6rem);
		}
	}
</style>
