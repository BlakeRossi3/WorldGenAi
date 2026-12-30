<script lang="ts">
	import { told, type Happening } from '#lib/data/chronicle.ts';
	import { armsOf, SHIELDS } from '#lib/data/arms.ts';
	import { AGES, seatOf, type History, type Moment } from '#lib/data/history.ts';
	import Arms from './Arms.svelte';
	import Card from './Card.svelte';
	import Lands from './Lands.svelte';

	/** What happened in the age shown, or to one realm; each line takes you there. */
	let {
		history,
		all,
		now,
		realm,
		close,
		turn,
		tell,
		visit
	}: {
		history: History;
		all: Happening[];
		now: Moment;
		/** The realm told of, or -1. */
		realm: number;
		close: () => void;
		/** Goes to a year. */
		turn: (year: number) => void;
		/** Opens a realm's chronicle. */
		tell: (realm: number) => void;
		visit: (happening: Happening) => void;
	} = $props();

	const { year } = $derived(now);
	const age = $derived(history.ages.findLastIndex((from) => from <= year));
	const lines = $derived(
		realm < 0
			? told(all, history.ages[age], (history.ages[age + 1] ?? history.doc.years + 1) - 1, 40)
			: told(all, 0, history.doc.years, 60, realm)
	);
</script>

<Card
	title={realm < 0 ? AGES[age].age : `Chronicle of ${history.doc.realms[realm].name}`}
	label="Chronicle"
	{close}
>
	{#snippet sign()}
		{#if realm >= 0}
			{@const seat = seatOf(history.doc.realms[realm], year)}
			<Arms
				arms={armsOf(history.doc, history.hues, realm, year)}
				shield={now.craft[seat] >= SHIELDS}
			/>
		{/if}
	{/snippet}
	{#if realm < 0 && history.doc.realms.length}
		<Lands {history} {year} {turn} {tell} />
	{/if}
	{#if realm >= 0 && lines.some((line) => !line.song)}
		<p>As its own scribes tell it.</p>
	{/if}
	{#if lines[0]?.song}
		<p class="song">Before anyone here could write, only songs and ruins tell what happened.</p>
	{/if}
	<ol>
		{#each lines as line (line)}
			<li class:past={line.year <= year}>
				<button type="button" class:song={line.song} onclick={() => visit(line)}>
					<b>{line.song ? `about ${Math.round(line.year / 50) * 50}` : line.year}</b>
					{(!line.song && line.sides?.[realm]) || line.text}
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
