<script lang="ts">
	import { armsOf, css, layers, SHIELD, SHIELDS, SIGNS } from '#lib/data/arms.ts';
	import { seatOf, type History, type Moment } from '#lib/data/history.ts';

	/** The coat of arms of a realm, or, before there are shields, only the sign on it. */
	let { history, now, realm }: { history: History; now: Moment; realm: number } = $props();
	const clip = $props.id();
	const { doc, hues } = $derived(history);
	/** The last year it stood, if it has fallen. */
	const year = $derived(Math.min(now.year, doc.realms[realm].ended));
	const arms = $derived(armsOf(doc, hues, realm, year));
</script>

<svg viewBox="0 0 24 28" role="img" aria-label="Its sign: {arms.sign}">
	{#if now.craft[seatOf(doc.realms[realm], year)] >= SHIELDS}
		<clipPath id={clip}><path d={SHIELD} /></clipPath>
		<g clip-path="url(#{clip})">
			{#each layers(arms) as [d, colour, x, y, size], k (k)}
				<path {d} fill={css(colour)} transform="translate({x} {y}) scale({size})" />
			{/each}
		</g>
		<path d={SHIELD} class="rim" />
	{:else}
		<path d={SIGNS[arms.sign]} fill={css(arms.field)} transform="translate(0 2)" />
	{/if}
</svg>

<style>
	svg {
		width: 1.9rem;
		vertical-align: middle;
		margin-right: 0.45rem;
	}
	.rim {
		fill: none;
		stroke: var(--ink);
		stroke-width: 1;
	}
</style>
