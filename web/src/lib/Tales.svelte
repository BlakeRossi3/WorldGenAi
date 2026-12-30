<script lang="ts">
	import type { Story } from '#lib/data/stories.ts';

	/** The great stories of a world, to choose one from. */
	let { stories, play }: { stories: Story[]; play: (story: Story) => void } = $props();
</script>

{#each stories as story (story.title)}
	<button type="button" onclick={() => play(story)}>
		<strong>{story.title}</strong>
		<span>{story.hook}</span>
	</button>
{/each}

<style>
	button {
		display: block;
		width: 100%;
		padding: 0.5rem 0;
		font: inherit;
		text-align: left;
		color: inherit;
		background: none;
		border: 0;
		border-bottom: 1px solid rgb(59 47 36 / 0.15);
		cursor: pointer;
	}
	strong {
		display: block;
		font-family: var(--font-display);
		color: var(--accent);
	}
</style>
