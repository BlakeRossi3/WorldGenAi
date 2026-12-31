<script lang="ts">
	import type { WorldDocument } from '#lib/data/contract.ts';
	import type { Attachment } from 'svelte/attachments';
	import { armsOf, SHIELDS } from '#lib/data/arms.ts';
	import {
		CELL,
		cities,
		nations,
		SIGHTS,
		sights,
		type City,
		type Nation,
		type Sight,
		type Way
	} from '#lib/data/atlas.ts';
	import { around, tell, told, type About, type Happening } from '#lib/data/chronicle.ts';
	import {
		AGES,
		count,
		dated,
		GOODS,
		inYear,
		type History,
		type Moment
	} from '#lib/data/history.ts';
	import type { Story } from '#lib/data/stories.ts';
	import { cellOf, type Town } from '#lib/data/world.ts';
	import type { Page, Shown } from './shown.svelte.ts';
	import Arms from './Arms.svelte';
	import Lands from './Lands.svelte';
	import Tales from './Tales.svelte';

	/** Everything there is to find in a world, in lists: each line takes you there. */
	let {
		shown,
		world,
		history,
		now,
		towns,
		summits,
		all,
		great,
		go,
		turn,
		play
	}: {
		shown: Shown;
		world: WorldDocument;
		history: History;
		now: Moment;
		/** By cell. */
		towns: Map<number, Town>;
		/** As loadSummits gives them. */
		summits: number[][];
		all: Happening[];
		great: Story[];
		/** Goes to a place, and to a year if one is given; `about` tells what is there. */
		go: (way: Way, year?: number, about?: Page) => void;
		/** Goes to a year. */
		turn: (year: number) => void;
		play: (story: Story) => void;
	} = $props();

	const ABOUT: [About, string][] = [
		['war', 'Wars'],
		['realm', 'Nations'],
		['ruler', 'Rulers'],
		['disaster', 'Disasters'],
		['work', 'Buildings'],
		['faith', 'Faiths and peoples'],
		['discovery', 'Discoveries'],
		['trade', 'Trade']
	];
	/** Lines a list shows at first, and adds each time more are asked for; and of each kind among all that a search finds. */
	const [MANY, FEW] = [60, 6];

	const { doc } = $derived(history);
	const { year } = $derived(now);
	const { sites } = $derived(world.mesh);
	const near = $derived(around(history, new Map([...towns].map(([c, t]) => [c, t.name]))));
	const query = $derived(shown.query.trim().toLowerCase());
	const has = (...texts: string[]) => texts.some((text) => text.toLowerCase().includes(query));
	/** Sorted one of the `ways`; and of what a search finds, that whose name begins so first. */
	const by = <T extends { name: string }>(
		list: T[],
		how: string,
		ways: Record<string, (a: T, b: T) => number>
	) => {
		const begins = (a: T) => Number(!!query && a.name.toLowerCase().startsWith(query));
		return list.toSorted(ways[how]).sort((a, b) => begins(b) - begins(a));
	};

	const realms = $derived(nations(history, now));
	const listedRealms = $derived(
		by(
			realms.filter((n) => (shown.past || query || n.stands) && has(n.name, n.ruler)),
			shown.nations,
			{
				people: (a, b) => b.people - a.people || b.ended - a.ended,
				land: (a, b) => b.cells - a.cells || b.ended - a.ended,
				age: (a, b) => a.founded - b.founded,
				name: (a, b) => a.name.localeCompare(b.name)
			}
		)
	);
	const nameOf = (realm: number) => (realm < 0 ? '' : doc.realms[realm].name);
	const places = $derived(cities(history, now, towns));
	const listedCities = $derived(
		by(
			places.filter((c) => has(c.name, nameOf(c.realm))),
			shown.cities,
			{
				people: (a, b) => b.people - a.people,
				name: (a, b) => a.name.localeCompare(b.name),
				nation: (a, b) =>
					nameOf(a.realm).localeCompare(nameOf(b.realm)) ||
					Number(b.capital) - Number(a.capital) ||
					b.people - a.people
			}
		)
	);
	const views = $derived(sights(world, history, now, near, summits));
	const listedViews = $derived(
		views.filter((s) => (!shown.sight || query || s.kind === shown.sight) && has(s.name, s.about))
	);
	const events = $derived.by(() => {
		const { about, realm, main, latest } = shown;
		const some = all.filter(
			(h) =>
				(query || !about || h.about === about) &&
				(query || realm < 0 || h.realms.includes(realm)) &&
				(!query || has(h.text))
		);
		const list = main && !query ? told(some, 0, doc.years, 120) : some;
		return latest ? list.toReversed() : list;
	});
	const wars = $derived(all.filter((h) => h.about === 'war' && h.to! >= year && h.year <= year));
	const lately = $derived(
		told(
			all.filter((h) => !wars.includes(h)),
			year - 60,
			year,
			12
		).toReversed()
	);

	const ageOf = (h: Happening) => history.ages.findLastIndex((from) => from <= h.year);

	let more = $state(1);
	$effect(() => {
		void [shown.tab, shown.query, shown.about, shown.realm, shown.main, shown.latest, shown.sight];
		more = 1;
	});

	const PHONE = 700;
	/** Close enough to a town to see all of it. */
	const town = ({ x, y }: { x: number; y: number }): Way => ({
		x,
		y,
		mpp: 1800 / Math.min(PHONE, innerWidth)
	});
	const seat = ({ seat }: Nation) =>
		town(towns.get(seat) ?? { x: sites[2 * seat], y: sites[2 * seat + 1] });
	/** The nation as a whole, in the last year it stood if it has fallen. */
	const land = (nation: Nation): [Way, number?] => {
		const wide = 3 * Math.sqrt(Math.max(nation.cells, 8) * CELL) * 1000;
		return [
			{ ...seat(nation), mpp: wide / Math.min(PHONE, innerWidth) },
			nation.stands ? undefined : Math.max(nation.founded, nation.ended - doc.step)
		];
	};
	const happened = (h: Happening) =>
		go({ x: sites[2 * h.cell], y: sites[2 * h.cell + 1], mpp: 60, spot: h.spot }, h.year, {
			...{
				kind: 'here',
				title: inYear(history, h.year),
				text: tell(h, h.to ?? h.year)
			},
			cell: h.cell
		});
	const see = (s: Sight) =>
		go(s, year, { kind: 'here', title: s.name, text: s.about, cell: cellOf(world.mesh, s) });
	const settle = (c: City) => go(town(c), year, { kind: 'place', cell: c.cell });
	const surprise = () => {
		const best = views.filter((s) => s.spot || s.kind === 'Volcanoes');
		const from = [
			...best.map((s) => () => see(s)),
			...places.slice(0, 12).map((c) => () => settle(c))
		];
		from[Math.floor(Math.random() * from.length)]();
	};

	const kept: Attachment<HTMLElement> = (list) => {
		list.scrollTop = shown.top;
		const keep = () => (shown.top = list.scrollTop);
		list.addEventListener('scroll', keep, { passive: true });
		return () => list.removeEventListener('scroll', keep);
	};
</script>

{#snippet nation(n: Nation)}
	<li class:gone={!n.stands}>
		<button
			type="button"
			class="line"
			onclick={() => go(...land(n), { kind: 'place', cell: n.seat })}
		>
			<Arms
				arms={armsOf(doc, history.hues, n.id, Math.min(year, n.ended))}
				shield={now.craft[n.seat] >= SHIELDS}
			/>
			<span class="what">
				<strong>{n.name}</strong>
				<small>
					{#if n.stands}
						{n.ruler}, since {dated(history, n.founded)}{#if n.foes.length}<em class="foes">
								at war with {n.foes.slice(0, 2).join(' and ')}{n.foes.length > 2
									? ' and others'
									: ''}
							</em>{/if}
					{:else}
						{dated(history, n.founded)} to {dated(history, n.ended)}{doc.realms[n.id].by >= 0
							? `, taken by ${nameOf(doc.realms[n.id].by)}`
							: ''}
					{/if}
				</small>
			</span>
			{#if n.stands}
				<span class="much">{count(n.people)}<small>{count(n.cells * CELL)} km²</small></span>
			{/if}
		</button>
		{#if !query}
			<span class="also">
				<button
					type="button"
					onclick={() => go(seat(n), land(n)[1], { kind: 'place', cell: n.seat })}
				>
					Capital
				</button>
				<button
					type="button"
					onclick={() => shown.open({ kind: 'chronicle', realm: n.id }, shown.size, true)}
				>
					Its story
				</button>
				<button
					type="button"
					onclick={() => shown.open({ kind: 'family', realm: n.id }, shown.size, true)}
				>
					Rulers
				</button>
			</span>
		{/if}
	</li>
{/snippet}

{#snippet city(c: City, place?: number)}
	<li>
		<button type="button" class="line" onclick={() => settle(c)}>
			{#if place !== undefined}<span class="place">{place + 1}</span>{/if}
			<span class="what">
				<strong>{c.name}</strong>
				<small>
					{[
						c.realm < 0
							? 'under no ruler'
							: c.capital
								? `capital of ${nameOf(c.realm)}`
								: nameOf(c.realm),
						c.port ? 'port' : c.good >= 0 ? 'market' : '',
						c.good >= 0 ? GOODS[c.good] : '',
						c.walled ? 'walled' : ''
					]
						.filter(Boolean)
						.join(' · ')}
				</small>
			</span>
			<span class="much">{count(c.people)}</span>
		</button>
	</li>
{/snippet}

{#snippet sight(s: Sight)}
	<li>
		<button type="button" class="line" onclick={() => see(s)}>
			<span class="what"><strong>{s.name}</strong><small>{s.about}</small></span>
		</button>
	</li>
{/snippet}

{#snippet event(h: Happening)}
	<li class:gone={h.year > year}>
		<button type="button" class="line" onclick={() => happened(h)}>
			<span class="what"><b>{dated(history, h.year)}</b> {tell(h, Math.max(year, h.to ?? 0))}</span>
		</button>
	</li>
{/snippet}

{#snippet rest(n: number)}
	{#if n > more * MANY}
		<button type="button" class="more" onclick={() => more++}>
			Show more ({(n - more * MANY).toLocaleString('en-US')})
		</button>
	{/if}
{/snippet}

{#snippet sorts(now: string, set: (how: string) => void, ways: [string, string][])}
	<div class="choices" role="group" aria-label="Sort by">
		{#each ways as [how, name] (how)}
			<button type="button" aria-pressed={now === how} onclick={() => set(how)}>{name}</button>
		{/each}
	</div>
{/snippet}

{#key [shown.tab, !query].join()}
	<div class="page list" {@attach kept}>
		{#if query}
			{@const found = [listedRealms, listedCities, listedViews, events]}
			{#if found.every((list) => !list.length)}<p>Nothing here is called that.</p>{/if}
			{#if listedRealms.length}<h3>Nations</h3>
				<ul>
					{#each listedRealms.slice(0, FEW) as n (n.id)}{@render nation(n)}{/each}
				</ul>{/if}
			{#if listedCities.length}<h3>Cities</h3>
				<ul>
					{#each listedCities.slice(0, FEW) as c (c.cell)}{@render city(c)}{/each}
				</ul>{/if}
			{#if listedViews.length}<h3>Sights</h3>
				<ul>
					{#each listedViews.slice(0, FEW) as s (s)}{@render sight(s)}{/each}
				</ul>{/if}
			{#if events.length}<h3>History</h3>
				<ul>
					{#each events.slice(0, more * MANY) as h (h)}{@render event(h)}{/each}
				</ul>
				{@render rest(events.length)}{/if}
		{:else if shown.tab === 'Now'}
			<button type="button" class="more" onclick={surprise}>Take me somewhere</button>
			{#if wars.length}
				<h3>Wars being fought</h3>
				<ul>
					{#each wars as h (h)}{@render event(h)}{/each}
				</ul>
			{/if}
			<h3>Lately</h3>
			{#if !lately.length}<p>Nothing much has happened for 60 years.</p>{/if}
			<ul>
				{#each lately as h (h)}{@render event(h)}{/each}
			</ul>
		{:else if shown.tab === 'Stories'}
			<p>The great stories of this world. Each flies you through where it happened.</p>
			{#if !towns.size}<p role="status">They are still being gathered…</p>{/if}
			<Tales stories={great} {play} />
		{:else if shown.tab === 'Nations'}
			{@render sorts(shown.nations, (how) => (shown.nations = how), [
				['people', 'People'],
				['land', 'Land'],
				['age', 'Oldest'],
				['name', 'A–Z']
			])}
			<label><input type="checkbox" bind:checked={shown.past} /> Fallen ones too</label>
			{#if !listedRealms.length}<p>There are no nations in this year yet.</p>{/if}
			<ul>
				{#each listedRealms as n (n.id)}{@render nation(n)}{/each}
			</ul>
		{:else if shown.tab === 'Cities'}
			{@render sorts(shown.cities, (how) => (shown.cities = how), [
				['people', 'People'],
				['nation', 'Nation'],
				['name', 'A–Z']
			])}
			<p>
				{places.length || 'No'} towns in this year, with the people in and around each.
			</p>
			<ul>
				{#each listedCities as c, k (c.cell)}{@render city(c, k)}{/each}
			</ul>
		{:else if shown.tab === 'History'}
			{#if doc.realms.length}
				<Lands {history} {year} {turn} tell={(realm: number) => (shown.realm = realm)} />
			{/if}
			<div class="choices" role="group" aria-label="About">
				<button type="button" aria-pressed={!shown.about} onclick={() => (shown.about = '')}>
					All
				</button>
				{#each ABOUT as [about, name] (about)}
					<button
						type="button"
						aria-pressed={shown.about === about}
						onclick={() => (shown.about = about)}
					>
						{name}
					</button>
				{/each}
			</div>
			<select bind:value={shown.realm} aria-label="Nation">
				<option value={-1}>All nations</option>
				{#each doc.realms
					.map(({ name }, id) => ({ name, id }))
					.sort((a, b) => a.name.localeCompare(b.name)) as { name, id } (id)}
					<option value={id}>{name}</option>
				{/each}
			</select>
			<label><input type="checkbox" bind:checked={shown.main} /> Main events only</label>
			<label><input type="checkbox" bind:checked={shown.latest} /> Latest first</label>
			{#if !events.length}<p>Nothing of that kind happened.</p>{/if}
			<ul>
				{#each events.slice(0, more * MANY) as h, k (h)}
					{@const age = ageOf(h)}
					{#if !k || age !== ageOf(events[k - 1])}<li class="age">
							<h3>{AGES[age].age}</h3>
						</li>{/if}
					{@render event(h)}
				{/each}
			</ul>
			{@render rest(events.length)}
		{:else}
			<div class="choices" role="group" aria-label="Kind">
				<button type="button" aria-pressed={!shown.sight} onclick={() => (shown.sight = '')}>
					All
				</button>
				{#each SIGHTS as kind (kind)}
					<button
						type="button"
						aria-pressed={shown.sight === kind}
						onclick={() => (shown.sight = kind)}
					>
						{kind}
					</button>
				{/each}
			</div>
			{#each SIGHTS.filter((kind) => !shown.sight || shown.sight === kind) as kind (kind)}
				{@const some = listedViews.filter((s) => s.kind === kind)}
				{#if some.length}
					<h3>{kind} <small>{some.length}</small></h3>
					<ul>
						{#each some.slice(0, shown.sight ? more * MANY : FEW) as s (s)}{@render sight(s)}{/each}
					</ul>
					{#if shown.sight}{@render rest(some.length)}{:else if some.length > FEW}
						<button type="button" class="more" onclick={() => (shown.sight = kind)}>
							All {some.length}
						</button>
					{/if}
				{:else if shown.sight}
					<p>There are none in this year.</p>
				{/if}
			{/each}
		{/if}
	</div>
{/key}

<style>
	:is(.line, .more, .also button) {
		font: inherit;
		color: inherit;
		background: none;
		border: 0;
		cursor: pointer;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		border-bottom: 1px solid rgb(59 47 36 / 0.15);
	}
	.gone {
		opacity: 0.65;
	}
	.age {
		position: sticky;
		top: 0;
		background: var(--paper);
	}
	.age h3 {
		margin: 0;
		padding: 0.5rem 0 0.2rem;
	}
	.line {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		min-height: 2.75rem;
		padding: 0.35rem 0;
		text-align: left;
	}
	.line:hover strong {
		color: var(--accent);
	}
	.what {
		flex: 1;
		min-width: 0;
	}
	.what small,
	.much small {
		display: block;
		color: var(--ink-faded);
	}
	.foes::before {
		content: ' · ';
	}
	em,
	b {
		font-style: normal;
		color: var(--accent);
	}
	b,
	.much,
	.place {
		font-variant-numeric: tabular-nums;
	}
	.much {
		text-align: right;
	}
	.place {
		width: 1.6rem;
		color: var(--ink-faded);
	}
	.also {
		display: flex;
		gap: 0.4rem;
		padding: 0 0 0.45rem 2.4rem;
	}
	.also button,
	.more {
		min-height: 2rem;
		padding: 0.15rem 0.7rem;
		font-size: 0.88rem;
		border: 1px solid rgb(138 117 88 / 0.6);
		border-radius: 1rem;
	}
	.more {
		width: 100%;
		min-height: 2.5rem;
		margin-top: 0.5rem;
	}
	select {
		width: 100%;
		height: 2.5rem;
		padding: 0 0.6rem;
		font: inherit;
		color: inherit;
		background: rgb(255 250 235 / 0.7);
		border: 1px solid var(--ink-faded);
		border-radius: 1.2rem;
	}
</style>
