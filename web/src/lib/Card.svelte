<script lang="ts">
	import type { Snippet } from 'svelte';

	/** A sheet of parchment over the map, above the time bar. */
	let {
		title,
		label,
		close,
		sign,
		children
	}: {
		title: string;
		label: string;
		close: () => void;
		/** Before the title. */
		sign?: Snippet;
		children: Snippet;
	} = $props();
</script>

<section aria-label={label}>
	<button type="button" onclick={close} aria-label="Close">×</button>
	<h2>{@render sign?.()}{title}</h2>
	{@render children()}
</section>

<style>
	section {
		position: absolute;
		left: 0.75rem;
		bottom: 7.5rem;
		width: 22rem;
		max-width: calc(100% - 5.5rem);
		max-height: calc(100% - 12rem);
		overflow: auto;
		padding: 0.6rem 0.9rem 0.8rem;
		font-size: 0.95rem;
		line-height: 1.35;
		color: var(--ink);
		background: rgb(239 227 200 / 0.94);
		border: 1px solid var(--ink-faded);
		box-shadow: 0 2px 10px rgb(59 47 36 / 0.15);
	}
	@media (max-width: 640px) {
		section {
			max-height: 42%;
		}
	}
	h2 {
		margin: 0 1.5rem 0.2rem 0;
		font-family: var(--font-display);
		font-size: 1.1rem;
	}
	button {
		position: absolute;
		top: 0;
		right: 0;
		width: 2.5rem;
		height: 2.5rem;
		font-size: 1.4rem;
		color: var(--ink);
		background: none;
		border: 0;
		cursor: pointer;
	}
</style>
