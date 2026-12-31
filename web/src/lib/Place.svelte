<script lang="ts">
	import type { WorldDocument } from '#lib/data/contract.ts';
	import { armsOf, SHIELDS } from '#lib/data/arms.ts';
	import {
		AGES,
		ages,
		count,
		crops,
		dated,
		FAIRS,
		GIFTS,
		GOODS,
		HERDS,
		HOMES,
		METALS,
		RENOWN,
		REVERES,
		rulerOf,
		seatOf,
		trades,
		woodUse,
		GREATER,
		WORKS,
		type History,
		type Moment
	} from '#lib/data/history.ts';
	import { GROWN } from '#lib/data/house.ts';
	import { customsOf, MOTIFS } from '#lib/data/customs.ts';
	import { legends } from '#lib/data/legends.ts';
	import { AIMS, BECAUSE, cause, named, number } from '#lib/data/names.ts';
	import { loadSpot } from '#lib/data/world.ts';
	import Wares from './Wares.svelte';
	import Arms from './Arms.svelte';
	import type { Shown } from './shown.svelte.ts';

	/** Who lives in one cell at one moment, and how. */
	let {
		shown,
		world,
		history,
		now,
		cell,
		town,
		visit
	}: {
		shown: Shown;
		world: WorldDocument;
		history: History;
		now: Moment;
		cell: number;
		/** The name of the town here, if there is one. */
		town: string | undefined;
		/** Goes to a spot, as loadSpot takes it. */
		visit: (spot: string) => void;
	} = $props();

	const { doc } = $derived(history);
	const { year } = $derived(now);
	const date = (year: number) => dated(history, year);
	const { mesh } = $derived(world);
	const name = (realm: number) => doc.realms[realm].name;
	const people = $derived(now.people[cell]);
	const craft = $derived(now.craft[cell]);
	const age = $derived(Math.min(5, Math.floor(craft)));
	const id = $derived(now.realm[cell]);
	const realm = $derived(doc.realms[id]);
	const ruler = $derived(realm && rulerOf(realm, year));
	const seat = $derived(realm && seatOf(realm, year));
	const folk = $derived(doc.folks[now.folk[cell]]);
	const faith = $derived(doc.faiths[now.faith[cell]]);
	const [cells, subjects] = $derived.by(() => {
		let [cells, subjects] = [0, 0];
		if (realm)
			now.realm.forEach((r, c) => {
				if (r === id) [cells, subjects] = [cells + 1, subjects + now.people[c]];
			});
		return [cells, subjects];
	});
	const wars = $derived(realm ? history.wars(year, id) : []);
	const bonds = $derived(
		doc.bonds.filter((b) => (b.lord === id || b.vassal === id) && b.from <= year && b.to >= year)
	);
	const lord = $derived(bonds.find((b) => b.vassal === id));
	const works = $derived(
		doc.monuments
			.map((m, number) => ({ ...m, number }))
			.filter((m) => m.cell === cell && m.year <= year)
	);
	const lake = $derived(
		doc.lakes.findLastIndex(
			(l) => l.cell === cell && l.from <= year && (year < l.to || l.to === doc.years)
		)
	);
	const market = $derived(
		doc.markets.find(
			(m) => m.cell === cell && m.from <= year && (year < m.to || m.to === doc.years)
		)
	);
	const battles = $derived(
		doc.wars
			.map((war, number) => ({ battle: war.battle, victor: history.victor(war), number }))
			.filter(({ battle }) => battle[1] === cell && battle[2] > 100 && battle[0] <= year)
	);
	const holy = $derived(
		doc.faiths.findLast(
			(f) => f.cell === cell && f.founded <= year && history.pilgrims(f, year) > 0
		)
	);
	const customs = $derived(folk && customsOf(doc, mesh, now.folk[cell]));
	const tales = $derived(people > 0 ? legends(history, cell, year) : []);
	const league = $derived(
		doc.leagues.find((l) => l.realms.includes(id) && l.from <= year && l.to >= year)
	);
	const decrees = $derived(doc.decrees.filter((d) => d.realm === id && d.year <= year));
	const mines = $derived(
		doc.mines.filter((m) => m.cell === cell && m.opened <= year && m.closed >= year)
	);
	const biome = $derived(mesh.biome[cell]);
	const wood = $derived(woodUse(mesh.temperature[cell], craft));
	const lives = $derived(ages(craft, !!market));
	const work = $derived(trades(craft, [2, 7, 8, 9].includes(biome), wood));

	// What a ruler was to the one before, and the founder of their house.
	const line = $derived.by(() => {
		if (!ruler) return '';
		const at = realm.rulers.indexOf(ruler);
		if (ruler.kin === 4) return 'chosen';
		if (!ruler.kin) return at ? 'first of a new house' : 'its first ruler';
		const kin = ['', 'child', 'sibling', 'cousin'][ruler.kin];
		return `${kin} of ${realm.rulers[at - 1].name}, of the house of ${realm.rulers.findLast((r, i) => i <= at && !r.kin)!.name}`;
	});
	const kind = $derived.by(() => {
		if (!realm || now.craft[seat] < 3) return 'A chiefdom';
		// Its order is the one it ended with; it was a kingdom while rulers followed their kin.
		const next = realm.rulers[realm.rulers.indexOf(ruler) + 1];
		const chosen = ruler.kin === 4 || !next || next.kin === 4;
		return ['A kingdom', 'A city republic', 'A temple state'][chosen ? realm.order : 0];
	});
</script>

<div class="page">
	<h2>
		{#if realm}
			<Arms arms={armsOf(doc, history.hues, id, year)} shield={now.craft[seat] >= SHIELDS} />
		{/if}
		{town ?? realm?.name ?? (people > 0 ? AGES[age].people : 'Empty land')}
	</h2>
	{#if town}
		<p>
			{!realm
				? 'Under no ruler'
				: seat === cell
					? `The seat of ${realm.name}`
					: `In ${realm.name}`}, {count(people)} people in and around it.
		</p>
	{/if}
	{#if realm}
		<p>
			{kind}, founded in {date(realm.founded)} by {realm.rulers[0].name}{#if realm.parent >= 0},
				when it broke away from {name(realm.parent)}
				{BECAUSE[realm.reason]}{/if}. Known for
			{RENOWN[realm.renown]}.
		</p>
		<p>
			Ruled by <strong>{named(doc, id, realm.rulers.indexOf(ruler))}</strong>, {line}, {year -
				ruler.born <
			GROWN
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
					At war with {name(war.defender)} since {date(war.from)}, begun by {rulerOf(
						realm,
						war.from
					).name}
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
	{:else}
		<p>{people > 0 ? 'No one rules here.' : 'No one lives here.'}</p>
	{/if}
	{#each tales as { tale, truth } (tale)}
		<p class="tale"><i>“{tale}”</i> <small>{truth}.</small></p>
	{/each}
	<dl>
		{#if realm}
			<dt>Realm</dt>
			<dd>{count(subjects)} people, {count(cells * 228)} km²</dd>
		{/if}
		{#if people > 0}
			<dt>Here</dt>
			<dd>
				{count(people)}
				{folk?.name}
				{seat === cell ? `in and around the seat of ${realm.name}` : 'in 228 km²'}
			</dd>
			{#if holy}
				<dt>Holy place</dt>
				<dd>
					where the faith of {holy.name} began; {count(history.pilgrims(holy, year))} pilgrims a year
				</dd>
			{/if}
			<dt>Of 100</dt>
			<dd>
				{work.map(([what, n]) => `${n} ${what}`).join(', ')}{#if now.bound[cell] > 0.02}; {Math.round(
						100 * now.bound[cell]
					)} are not free{/if}
			</dd>
			<dt>Of 100 born</dt>
			<dd>
				{lives.grown} live to be 15, {lives.old} to be 60. Of 100 alive {lives.children} are children,
				{lives.elders} are over 60
			</dd>
			{#if age}
				<dt>Food</dt>
				<dd>
					{mesh.temperature[cell] > 0
						? crops(mesh.temperature[cell], mesh.rainfall[cell])
						: 'milk and meat'}{#if HERDS[biome]}; {HERDS[biome]}{/if}
				</dd>
			{/if}
			<dt>They wear</dt>
			<dd>
				{#if craft < 0.9}
					hides sewn with sinew
				{:else if customs}
					{customs.dress}, {customs.colours.join(' and ')} with {MOTIFS[customs.motif][0]}; their
					pots are {customs.clayed}
					<Wares {...customs} />
				{/if}
			</dd>
			<dt>Homes</dt>
			<dd>
				{HOMES[age][0]}{#if age}, about {HOMES[age][1]} trees each{/if}
			</dd>
			<dt>Wood</dt>
			<dd>{count(wood * people)} trees’ worth a year</dd>
		{/if}
		<dt>Trees</dt>
		<dd>
			{#if history.first.trees[cell]}{count(now.trees[cell])} standing, {Math.round(
					(100 * now.trees[cell]) / history.first.trees[cell]
				)}% of the old forest{:else}hardly any grow here{/if}
		</dd>
		{#await loadSpot(world.seed, `caves/${cell}`) then [cave]}
			{#if cave}
				<dt>Cave</dt>
				<dd>
					<button type="button" class="there" onclick={() => visit(`caves/${cell}`)}>
						at the foot of a slope
					</button>{age ? '' : '; bands live in such ones for some years, and move on'}
				</dd>
			{/if}
		{/await}
		{#each mines as mine (mine)}
			<dt>Mine</dt>
			<dd>{METALS[mine.metal]}, since {date(mine.opened)}</dd>
		{/each}
		{#if market}
			<dt>{market.port ? 'Port' : 'Market'}</dt>
			<dd>
				lives off the trade in {GOODS[market.good]}, since {date(market.from)}{market.bought ===
				market.good
					? ''
					: `, and buys ${GOODS[market.bought]}`}{craft >= FAIRS
					? ', with a fair every autumn'
					: ''}{market.silted && market.silted <= now.year
					? `; its harbour silted up in ${date(market.silted)}`
					: ''}
			</dd>
		{/if}
		{#if lake >= 0}
			<dt>Lake</dt>
			<dd>
				<button type="button" class="there" onclick={() => visit(`lakes/${lake}`)}>
					behind a landslide
				</button>
				of {date(doc.lakes[lake].from)}{#if doc.lakes[lake].homeless}, over the homes of {count(
						doc.lakes[lake].homeless
					)} people{/if}
			</dd>
		{/if}
		{#each works as { what, year: built, realm, ruler, robbed, raised, number } (number)}
			{@const form = raised.findLastIndex((done) => done <= year)}
			<dt>Work</dt>
			<dd>
				<button type="button" class="there" onclick={() => visit(`works/${number}`)}>
					{WORKS[what]}
				</button>, by
				{doc.realms[realm].rulers[ruler].name} in {date(built)}{#if form >= 0}, and since {date(
						raised[form]
					)}
					{GREATER[what][form]}{/if}{#if robbed && robbed <= year}; its stones are in people’s
					houses since
					{date(robbed)}{/if}
			</dd>
		{/each}
		{#each battles.slice(-2) as { battle, victor: [won, lost], number } (number)}
			<dt>Battle</dt>
			<dd>
				<button type="button" class="there" onclick={() => visit(`battles/${number}`)}>
					{name(won)} defeats {name(lost)}
				</button>
				in {date(battle[0])}: {count(battle[2])} dead
			</dd>
		{/each}
		{#if people > 0 && faith}
			<dt>Faith</dt>
			<dd>{faith.name}, of {REVERES[faith.reveres]}</dd>
		{/if}
	</dl>
</div>

<style>
	p {
		margin: 0;
	}
	p + p {
		margin-top: 0.35rem;
	}
	.war {
		color: var(--accent);
	}
	.tale {
		margin-top: 0.5rem;
	}
	small {
		color: var(--ink-faded);
	}
	.there {
		padding: 0;
		font: inherit;
		color: inherit;
		background: none;
		border: 0;
		cursor: pointer;
		text-decoration: underline;
	}
	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.15rem 0.75rem;
		margin: 0.5rem 0 0;
	}
	dt {
		color: var(--ink-faded);
	}
	dd {
		margin: 0;
	}
</style>
