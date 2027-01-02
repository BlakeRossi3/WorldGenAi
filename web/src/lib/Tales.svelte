<script lang="ts">
	import type { Story } from '#lib/data/stories.ts';

	/** The great stories of a world, to choose one from. */
	let { stories, play }: { stories: Story[]; play: (story: Story) => void } = $props();
</script>

{#each stories as story (story.title)}
	<button type="button" class="row" onclick={() => play(story)}>
		<strong>{story.title}</strong>
		<span>{story.hook}</span>
	</button>
{/each}

<style>
	button {
		padding-block: 0.5rem;
	}
	strong {
		display: block;
		font-family: var(--font-display);
		color: var(--accent);
	}
</style>
