<script lang="ts" generics="T">
	/** A row of pills to choose one from. */
	let {
		label,
		of,
		value = $bindable()
	}: { label: string; of: readonly (readonly [T, name: string])[]; value: T } = $props();
</script>

<div class="choices" role="group" aria-label={label}>
	{#each of as [one, name] (one)}
		<button type="button" aria-pressed={value === one} onclick={() => (value = one)}>{name}</button>
	{/each}
</div>
