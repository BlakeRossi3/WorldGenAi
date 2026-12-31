<script lang="ts">
	import type { Shown } from './shown.svelte.ts';

	/** How the map looks: the light, the season, and what is written on it. */
	let { shown }: { shown: Shown } = $props();
</script>

{#snippet choice(name: string, on: boolean, choose: () => void)}
	<button type="button" aria-pressed={on} onclick={choose}>{name}</button>
{/snippet}

<div class="page">
	<h2>How it looks</h2>
	<h3>Time of day</h3>
	<div class="choices" role="group" aria-label="Time of day">
		{#each ['Day', 'Dusk', 'Night'] as name, k (name)}
			{@render choice(name, shown.hour === k / 2, () => (shown.hour = k / 2))}
		{/each}
	</div>
	<h3>Season</h3>
	<div class="choices" role="group" aria-label="Season">
		{#each ['spring', 'summer', 'autumn', 'winter'] as const as name (name)}
			{@render choice(
				name[0].toUpperCase() + name.slice(1),
				shown.season === name,
				() => (shown.season = name)
			)}
		{/each}
	</div>
	<h3>On the map</h3>
	<label><input type="checkbox" bind:checked={shown.names} /> Names</label>
	<label><input type="checkbox" bind:checked={shown.borders} /> Whose land it is</label>
	<label><input type="checkbox" bind:checked={shown.cells} /> The cells it is made of</label>
	<h3>This device</h3>
	<label>
		<input
			type="checkbox"
			checked={shown.saving}
			onchange={(e) => shown.save(e.currentTarget.checked)}
		/>
		<span>Save battery <small>A softer picture that keeps a phone cooler</small></span>
	</label>
</div>
