<script lang="ts">
	import { tell as words, told, type Happening } from '#lib/data/chronicle.ts';
	import { armsOf, SHIELDS } from '#lib/data/arms.ts';
	import { dated, seatOf, type History, type Moment } from '#lib/data/history.ts';
	import Arms from './Arms.svelte';
	import Card from './Card.svelte';

	/** What happened to one realm, as it tells it; each line takes you there. */
	let {
		history,
		all,
		now,
		realm,
		close,
		visit
	}: {
		history: History;
		all: Happening[];
		now: Moment;
		realm: number;
		close: () => void;
		visit: (happening: Happening) => void;
	} = $props();

	const { year } = $derived(now);
	/** To 50 years, as people count them. */
	const roughly = (year: number) => {
		const off = Math.round((year - history.dawn) / 50) * 50;
		return history.dawn + (off || 50);
	};
	const lines = $derived(told(all, 0, history.doc.years, 60, realm));
	const seat = $derived(seatOf(history.doc.realms[realm], year));
</script>

<Card title="Chronicle of {history.doc.realms[realm].name}" label="Chronicle" {close}>
	{#snippet sign()}
		<Arms
			arms={armsOf(history.doc, history.hues, realm, year)}
			shield={now.craft[seat] >= SHIELDS}
		/>
	{/snippet}
	{#if lines.some((line) => !line.song)}
		<p>As its own scribes tell it.</p>
	{/if}
	{#if lines[0]?.song}
		<p class="song">Before anyone here could write, only songs and ruins tell what happened.</p>
	{/if}
	<ol>
		{#each lines as line (line)}
			<li class:past={line.year <= year}>
				<button type="button" class:song={line.song} onclick={() => visit(line)}>
					<b>
						{line.song ? `about ${dated(history, roughly(line.year))}` : dated(history, line.year)}
					</b>
					{words(line, year, realm)}
				</button>
			</li>
		{/each}
	</ol>
</Card>

<style>
	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		opacity: 0.6;
	}
	p {
		margin: 0 0 0.4rem;
		color: var(--ink-faded);
	}
	.song {
		font-style: italic;
	}
	.past {
		opacity: 1;
	}
	button {
		display: block;
		width: 100%;
		padding: 0.3rem 0;
		font: inherit;
		text-align: left;
		color: inherit;
		background: none;
		border: 0;
		border-bottom: 1px solid rgb(59 47 36 / 0.15);
		cursor: pointer;
	}
	b {
		font-variant-numeric: tabular-nums;
		color: var(--accent);
	}
</style>
