<script lang="ts">
	import { dated, GIFTS, RENOWN, rulerOf, seatOf } from '#lib/data/history.ts';
	import type { History, Moment } from '#lib/data/history.ts';
	import { GROWN } from '#lib/data/house.ts';
	import { AIMS, BECAUSE, cause, named, number, reigning } from '#lib/data/names.ts';
	import type { Shown } from './shown.svelte.ts';

	/** Who rules a realm at one moment, and how it stands with others. */
	let { shown, history, now, id }: { shown: Shown; history: History; now: Moment; id: number } =
		$props();

	const { doc } = $derived(history);
	const { year } = $derived(now);
	const date = (year: number) => dated(history, year);
	const name = (realm: number) => doc.realms[realm].name;
	const realm = $derived(doc.realms[id]);
	const reign = $derived(reigning(doc, id, year));
	const ruler = $derived(realm.rulers[reign]);
	const wars = $derived(history.wars(year, id));
	const bonds = $derived(
		doc.bonds.filter((b) => (b.lord === id || b.vassal === id) && b.from <= year && b.to >= year)
	);
	const lord = $derived(bonds.find((b) => b.vassal === id));
	const league = $derived(
		doc.leagues.find((l) => l.realms.includes(id) && l.from <= year && l.to >= year)
	);
	const decrees = $derived(doc.decrees.filter((d) => d.realm === id && d.year <= year));

	/** What its ruler was to the one before, and the founder of their house. */
	const line = $derived.by(() => {
		if (ruler.kin === 4) return 'chosen';
		if (!ruler.kin) return reign ? 'first of a new house' : 'its first ruler';
		const kin = ['', 'child', 'sibling', 'cousin'][ruler.kin];
		return `${kin} of ${realm.rulers[reign - 1].name}, of the house of ${realm.rulers.findLast((r, i) => i <= reign && !r.kin)!.name}`;
	});
	const kind = $derived.by(() => {
		if (now.craft[seatOf(realm, year)] < 3) return 'A chiefdom';
		// Its order is the one it ended with; it was a kingdom while rulers followed their kin.
		const next = realm.rulers[reign + 1];
		const chosen = ruler.kin === 4 || !next || next.kin === 4;
		return ['A kingdom', 'A city republic', 'A temple state'][chosen ? realm.order : 0];
	});
</script>

<p>
	{kind}, founded in {date(realm.founded)} by {realm.rulers[0].name}{#if realm.parent >= 0}, when it
		broke away from {name(realm.parent)}
		{BECAUSE[realm.reason]}{/if}. Known for
	{RENOWN[realm.renown]}.
</p>
<p>
	Ruled by <strong>{named(doc, id, reign)}</strong>, {line}, {year - ruler.born < GROWN
		? 'a child, for whom others rule'
		: GIFTS[ruler.gift]}, aged {year - ruler.born > 0 ? year - ruler.born : 'under one'}, since {date(
		ruler.from
	)}{#if ruler.rose}, when the one before was overthrown {BECAUSE[ruler.rose]}{/if}.
	{#if ruler.aim}Wants {AIMS[ruler.aim].replace(
			'%s',
			ruler.target < 0 ? '' : name(ruler.target)
		)}{#if ruler.sworn}, as {number(ruler.sworn)} ruler{ruler.sworn > 1 ? 's' : ''} before them did{/if}.{/if}
	{#if ruler.tax}Takes up to {ruler.tax} of every 100 sacks in tax.{/if}
</p>
{#if decrees.length}
	<p>
		{decrees
			.map(
				(d) =>
					`${['Laws written', 'Coins since', 'Less silver in the coins since'][d.what]} ${date(d.year)}`
			)
			.join('. ')}.
	</p>
{/if}
{#if league}
	<p>
		In league with {league.realms
			.filter((r) => r !== id && doc.realms[r].founded <= year && doc.realms[r].ended > year)
			.map(name)
			.join(', ')} since {date(league.from)}.
	</p>
{/if}
{#if lord}<p>Pays tribute to {name(lord.lord)}.</p>{/if}
{#if bonds.length > (lord ? 1 : 0)}
	<p>
		Takes tribute from {bonds
			.filter((b) => b.lord === id)
			.map((b) => name(b.vassal))
			.join(', ')}.
	</p>
{/if}
{#each wars.slice(0, 3) as war (war)}
	<p class="war">
		{#if war.attacker === id}
			At war with {name(war.defender)} since {date(war.from)}, begun by {rulerOf(realm, war.from)
				.name}
			{cause(history, war)}.
		{:else if war.defender === id}
			Attacked by {name(war.attacker)} since {date(war.from)}: {rulerOf(
				doc.realms[war.attacker],
				war.from
			).name} began the war {cause(history, war)}.
		{:else}
			Fights beside {name(war.with.includes(id) ? war.attacker : war.defender)} against {name(
				war.with.includes(id) ? war.defender : war.attacker
			)}.
		{/if}
	</p>
{/each}
<div class="choices">
	<button
		type="button"
		onclick={() => shown.open({ kind: 'chronicle', realm: id }, shown.size, true)}
	>
		Its chronicle
	</button>
	{#if ruler.kin !== 4}
		<button
			type="button"
			onclick={() => shown.open({ kind: 'family', realm: id }, shown.size, true)}
		>
			Its ruling house
		</button>
	{/if}
</div>

<style>
	.war {
		color: var(--accent);
	}
</style>
