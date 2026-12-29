<script lang="ts">
	import { told, type Happening } from '#lib/data/chronicle.ts';
	import { AGES, type History } from '#lib/data/history.ts';
	import Card from './Card.svelte';

	/** What happened in the age shown, or to one realm; each line takes you there. */
	let {
		history,
		all,
		year,
		realm,
		close,
		visit
	}: {
		history: History;
		all: Happening[];
		year: number;
		/** The realm told of, or -1. */
		realm: number;
		close: () => void;
		visit: (happening: Happening) => void;
	} = $props();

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
	<ol>
		{#each lines as line (line)}
			<li class:past={line.year <= year}>
				<button type="button" onclick={() => visit(line)}><b>{line.year}</b> {line.text}</button>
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
