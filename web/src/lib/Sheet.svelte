<script lang="ts">
	import type { Snippet } from 'svelte';
	import { phone, type Shown, type Size } from './shown.svelte.ts';

	/** The one sheet of parchment over the map. On a phone it comes from below, and is dragged by its head to a peek, half or all of the screen; else it stands at the left. */
	let {
		shown,
		label,
		tall = $bindable(0),
		also,
		children
	}: {
		shown: Shown;
		label: string;
		/** How many pixels of the map it hides from below. */
		tall?: number;
		/** Buttons beside Close. */
		also?: Snippet;
		children: Snippet;
	} = $props();

	let height = $state(0);
	$effect(() => {
		tall = phone.current ? height : 0;
		return () => (tall = 0);
	});

	const SIZES: Size[] = ['peek', 'half', 'full'];
	let sheet: HTMLElement;
	/** Where a drag began, and how high the sheet then was. */
	let grip: { y: number; height: number } | null = null;
	/** Its height while it is dragged. */
	let dragged = $state<number | null>(null);

	function grab(e: PointerEvent & { currentTarget: HTMLElement }) {
		if (!phone.current || (e.target as Element).closest('button')) return;
		grip = { y: e.clientY, height: sheet.offsetHeight };
		e.currentTarget.setPointerCapture(e.pointerId);
	}
	function drag(e: PointerEvent) {
		if (grip) dragged = Math.max(0, grip.height + grip.y - e.clientY);
	}
	function drop(e: PointerEvent) {
		if (!grip) return;
		const by = grip.y - e.clientY;
		grip = dragged = null;
		const at = SIZES.indexOf(shown.size);
		// A tap opens it wider, or narrows it again; a drag of some way goes on to the next size.
		if (Math.abs(by) < 8) shown.size = shown.size === 'half' ? 'full' : 'half';
		else if (Math.abs(by) > 40) {
			const to = at + Math.sign(by) * (Math.abs(by) > innerHeight * 0.45 ? 2 : 1);
			if (to < 0) shown.close();
			else shown.size = SIZES[Math.min(2, to)];
		}
	}
</script>

<section
	class="paper {shown.size}"
	class:dragged={dragged !== null}
	aria-label={label}
	bind:this={sheet}
	bind:offsetHeight={height}
	style:height={dragged === null ? null : `${dragged}px`}
>
	<!-- svelte-ignore a11y_no_static_element_interactions (the buttons do all that a drag does) -->
	<div
		class="head"
		onpointerdown={grab}
		onpointermove={drag}
		onpointerup={drop}
		onpointercancel={() => (grip = dragged = null)}
	>
		{#if shown.pages.length > 1}
			<button type="button" onclick={() => shown.back()} aria-label="Back">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" /></svg>
			</button>
		{/if}
		<i></i>
		{@render also?.()}
		<button type="button" onclick={() => shown.close()} aria-label="Close">
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
		</button>
	</div>
	<div class="body">{@render children()}</div>
</section>

<style>
	section {
		position: absolute;
		z-index: 2;
		top: calc(var(--top) + 0.25rem);
		left: 0.75rem;
		bottom: calc(var(--bar) + 0.75rem);
		width: 25rem;
		display: flex;
		flex-direction: column;
		font-size: 1rem;
		line-height: 1.35;
		background: var(--paper);
	}
	.head {
		flex: none;
		display: flex;
		align-items: center;
		height: 2.5rem;
		padding: 0 0.25rem;
	}
	.head :global(button) {
		width: 2.75rem;
		height: 2.5rem;
		padding: 0;
		color: var(--ink);
		background: none;
		border: 0;
		cursor: pointer;
	}
	.head :global(svg) {
		width: 1.4rem;
		vertical-align: middle;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	i {
		flex: 1;
	}
	.body {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	@media (max-width: 900px) and (orientation: portrait) {
		section {
			top: auto;
			left: 0;
			right: 0;
			bottom: var(--bar);
			width: auto;
			border-width: 1px 0 0;
			border-radius: 1rem 1rem 0 0;
			box-shadow: 0 -4px 20px rgb(59 47 36 / 0.25);
			transition: height 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
			animation: rise 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
		}
		.dragged {
			transition: none;
		}
		.peek {
			height: 8.75rem;
		}
		.half {
			height: 44dvh;
		}
		.full {
			height: calc(100dvh - var(--bar) - var(--top));
		}
		.peek .body {
			overflow: hidden;
			mask-image: linear-gradient(black 70%, transparent);
		}
		.head {
			position: relative;
			height: 2.25rem;
			touch-action: none;
			cursor: grab;
		}
		/* What to drag it by. */
		.head::before {
			content: '';
			position: absolute;
			top: 0.5rem;
			left: 50%;
			width: 2.5rem;
			height: 0.25rem;
			translate: -50%;
			border-radius: 1rem;
			background: var(--ink-faded);
			opacity: 0.6;
		}
	}
	@keyframes rise {
		from {
			translate: 0 100%;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		section {
			transition: none;
			animation: none;
		}
	}
</style>
