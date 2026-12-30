<script lang="ts">
	import { armsOf, SHIELDS } from '#lib/data/arms.ts';
	import { dated, seatOf, type History, type Moment } from '#lib/data/history.ts';
	import { houses, type Member } from '#lib/data/house.ts';
	import Arms from './Arms.svelte';
	import Card from './Card.svelte';

	/** The family tree of the houses that ruled a realm, up to the year shown. */
	let {
		history,
		now,
		realm,
		close
	}: { history: History; now: Moment; realm: number; close: () => void } = $props();

	const { doc } = $derived(history);
	const date = (year: number) => dated(history, year);
	const { rulers, name, ended } = $derived(doc.realms[realm]);
	const year = $derived(Math.min(now.year, ended));
	const all = $derived(
		houses(
			doc.realms[realm],
			doc.weddings.filter((w) => w.realm === realm),
			year
		)
	);
	const ENDS = ['died', 'fell in battle', 'was murdered', 'was overthrown', 'ruled to the end'];

	const told = (k: number) => {
		const { from, born, death } = rulers[k];
		const next = rulers[k + 1]?.from ?? ended;
		if (next > year || death === 4) return `born ${date(born)}, rules since ${date(from)}`;
		return `${date(born)}–${death === 3 ? '' : date(next)}, ruled from ${date(from)} and ${ENDS[death]}${death === 3 ? ` in ${date(next)}` : ` aged ${next - born}`}`;
	};
	const brood = ({ others, young }: Member) =>
		[
			others - young && `${others - young} more ${others - young === 1 ? 'child' : 'children'}`,
			young && `${young} who died young`
		]
			.filter(Boolean)
			.join(', ');
</script>

{#snippet branch(members: Member[])}
	<ul>
		{#each members as member (member.born)}
			<li>
				{#if member.ruler >= 0}
					<strong>{rulers[member.ruler].name}</strong>
					<span>{told(member.ruler)}</span>
				{:else}
					<span>
						A child, born {date(member.born)}, married into the house of {doc.realms[member.wed!.to]
							.name}
						in {date(member.wed!.year)}
					</span>
				{/if}
				{#if brood(member)}<span class="others">{brood(member)}</span>{/if}
				{#if member.children.length}{@render branch(member.children)}{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<Card title="Houses of {name}" label="Family tree" {close}>
	{#snippet sign()}
		<Arms
			arms={armsOf(doc, history.hues, realm, year)}
			shield={now.craft[seatOf(doc.realms[realm], year)] >= SHIELDS}
		/>
	{/snippet}
	{#each all as { first, members } (first)}
		<h3>House of {rulers[first].name}</h3>
		{@render branch(members)}
	{:else}
		<p>No house ever ruled here.</p>
	{/each}
</Card>

<style>
	h3 {
		margin: 0.6rem 0 0.2rem;
		font-family: var(--font-display);
		font-size: 1rem;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		position: relative;
		padding: 0.15rem 0 0.15rem 0.8rem;
		border-left: 1px solid var(--ink-faded);
	}
	li:last-child {
		border-left-color: transparent;
	}
	/* The line that joins each to their parent. */
	li::before {
		content: '';
		position: absolute;
		left: -1px;
		top: 0;
		width: 0.6rem;
		height: 0.85rem;
		border: solid var(--ink-faded);
		border-width: 0 0 1px 1px;
	}
	span {
		font-size: 0.85rem;
		color: var(--ink-faded);
	}
	.others {
		display: block;
		font-style: italic;
	}
</style>
