<script lang="ts">
	import { MOTIFS, POTS, type Customs } from '#lib/data/customs.ts';

	/** A pot and a strip of cloth as a people makes them. */
	let { clay, dyes, motif, pot }: Customs = $props();
	const id = $props.id();
	const css = (colour: number) => `#${colour.toString(16).padStart(6, '0')}`;
</script>

<svg viewBox="0 0 84 40" aria-hidden="true">
	<pattern id="{id}p" width="8" height="8" patternUnits="userSpaceOnUse">
		<path d={MOTIFS[motif][1]} fill="none" stroke="#efe6cf" stroke-width="1.3" />
	</pattern>
	<clipPath id="{id}c"><path d={POTS[pot]} /></clipPath>
	<path d={POTS[pot]} fill={css(clay)} />
	<rect y="16" width="32" height="8" fill="url(#{id}p)" clip-path="url(#{id}c)" />
	<rect x="42" y="4" width="40" height="32" fill={css(dyes[0])} />
	<rect x="42" y="8" width="40" height="24" fill="url(#{id}p)" />
	<rect x="42" y="4" width="40" height="4" fill={css(dyes[1])} />
	<rect x="42" y="32" width="40" height="4" fill={css(dyes[1])} />
</svg>

<style>
	svg {
		display: block;
		width: 5.2rem;
		margin-top: 0.2rem;
	}
</style>
