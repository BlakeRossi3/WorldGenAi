<script lang="ts">
	import Choices from './Choices.svelte';
	import type { Shown } from './shown.svelte.ts';

	/** How the map looks: the light, the season, and what is written on it. */
	let { shown }: { shown: Shown } = $props();
	const HOURS = [
		[1.5, 'Dawn'],
		[0, 'Day'],
		[0.5, 'Dusk'],
		[1, 'Night']
	] as const;
	const SEASONS = [
		['spring', 'Spring'],
		['summer', 'Summer'],
		['autumn', 'Autumn'],
		['winter', 'Winter']
	] as const;
</script>

<div class="page">
	<h2>How it looks</h2>
	<h3>Time of day</h3>
	<Choices
		label="Time of day"
		of={HOURS}
		bind:value={
			() => (shown.passing ? -1 : shown.hour),
			(hour) => ([shown.hour, shown.passing] = [hour, false])
		}
	/>
	<label><input type="checkbox" bind:checked={shown.passing} /> Let the day go by</label>
	<h3>Season</h3>
	<Choices label="Season" of={SEASONS} bind:value={shown.season} />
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
