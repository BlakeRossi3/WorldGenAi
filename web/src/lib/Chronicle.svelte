<script lang="ts">
	import { tell as words, told, type Happening } from '#lib/data/chronicle.ts';
	import { dated, type History, type Moment } from '#lib/data/history.ts';
	import Arms from './Arms.svelte';

	/** What happened to one realm, as it tells it; each line takes you there. */
	let {
		history,
		all,
		now,
		realm,
		visit
	}: {
		history: History;
		all: Happening[];
		now: Moment;
		realm: number;
		visit: (happening: Happening) => void;
	} = $props();

	const { year } = $derived(now);
	/** To 50 years, as people count them. */
	const roughly = (year: number) => {
		const off = Math.round((year - history.dawn) / 50) * 50;
		return history.dawn + (off || 50);
	};
	const lines = $derived(told(all, 0, history.doc.years, 60, realm));
</script>

<div class="page">
	<h2>
		<Arms {history} {now} {realm} />
		Chronicle of {history.doc.realms[realm].name}
	</h2>
	{#if lines.some((line) => !line.song)}
		<p>As its own scribes tell it.</p>
	{/if}
	{#if lines[0]?.song}
		<p class="song">Before anyone here could write, only songs and ruins tell what happened.</p>
	{/if}
	<ol>
		{#each lines as line (line)}
			<li class:past={line.year <= year}>
				<button type="button" class="row" class:song={line.song} onclick={() => visit(line)}>
					<b>
						{line.song ? `about ${dated(history, roughly(line.year))}` : dated(history, line.year)}
					</b>
					{words(line, year, realm)}
				</button>
			</li>
		{/each}
	</ol>
</div>

<style>
	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		color: var(--ink-faded);
	}
	p {
		margin: 0 0 0.4rem;
		color: var(--ink-faded);
	}
	.song {
		font-style: italic;
	}
	.past {
		color: inherit;
	}
	b {
		font-variant-numeric: tabular-nums;
		color: var(--accent);
	}
</style>
