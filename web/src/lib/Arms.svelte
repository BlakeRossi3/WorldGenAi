<script lang="ts">
	import { layers, SHIELD, SIGNS, type Arms } from '#lib/data/arms.ts';

	/** A coat of arms, or, before there are shields, only the sign on it. */
	let { arms, shield }: { arms: Arms; shield: boolean } = $props();
	const clip = $props.id();
	const css = (colour: number) => `#${colour.toString(16).padStart(6, '0')}`;
</script>

<svg viewBox="0 0 24 28" role="img" aria-label="Its sign: {arms.sign}">
	{#if shield}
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
