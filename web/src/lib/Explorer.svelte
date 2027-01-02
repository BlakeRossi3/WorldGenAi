<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page as address } from '$app/state';
	import { cities, type City, type Way } from '#lib/data/atlas.ts';
	import { happenings, news, tell, told, type Happening } from '#lib/data/chronicle.ts';
	import type { WorldDocument } from '#lib/data/contract.ts';
	import { inTown, inYear, type History } from '#lib/data/history.ts';
	import { keep, kept, type Saved } from '#lib/data/kept.ts';
	import { stories, type Story } from '#lib/data/stories.ts';
	import { cellOf, loadSpot, loadSummits, type Town } from '#lib/data/world.ts';
	import type { MapRenderer, View } from '#lib/render/MapRenderer.ts';
	import { bars, phone, TABS, type Page, type Shown } from './shown.svelte.ts';
	import Atlas from './Atlas.svelte';
	import Buttons from './Buttons.svelte';
	import Chronicle from './Chronicle.svelte';
	import Family from './Family.svelte';
	import Film from './Film.svelte';
	import Look from './Look.svelte';
	import Menu from './Menu.svelte';
	import Place from './Place.svelte';
	import Sheet from './Sheet.svelte';
	import Time from './Time.svelte';

	/** All that lies over the map: search and lists above, the time below, a sheet for what is asked, and buttons for the view. */
	let {
		seed,
		world,
		history,
		towns,
		renderer,
		shown,
		view,
		waiting,
		year = $bindable()
	}: {
		/** As the address has it. */
		seed: string;
		world: WorldDocument;
		history: History;
		/** By cell; none until the engine has told them. */
		towns: Map<number, Town>;
		renderer: MapRenderer;
		shown: Shown;
		view: View | undefined;
		/** Whether what there is to see here is still on its way. */
		waiting: boolean;
		year: number;
	} = $props();

	let playing = $state(false);
	let film = $state.raw<Story | null>(null);
	let tall = $state(0);
	let search = $state<HTMLInputElement>();
	const { doc, ages } = $derived(history);
	const { sites } = $derived(world.mesh);
	const now = $derived(history.at(year));
	const { page } = $derived(shown);

	let summits = $state.raw<number[][]>([]);
	$effect(() => void loadSummits(world.seed).then((all) => (summits = all)));
	const places = $derived(cities(history, now, towns));
	const names = $derived(new Map([...towns].map(([c, t]) => [c, t.name])));
	const all = $derived(happenings(history, history.first, names));
	const headline = $derived(news(all, ages, year));
	const great = $derived(towns.size ? stories(world, history, names) : []);
	/** The great events, to step through. */
	const steps = $derived(told(all, 0, doc.years, 200));

	$effect(() => renderer.tell(history, now));
	/** How many pixels of the map lie under what is above it and below it, or left of it: a phone's sheet as high as a peek at least. */
	const hidden = $derived.by(() => {
		if (shown.bare) return { left: 0, top: 0, below: 0 };
		const { top, below, rem } = bars();
		if (!phone.current) return { left: page ? 25.75 * rem : 0, top, below };
		const sheet = !page ? 0 : shown.size === 'half' ? innerHeight * 0.44 : 8.75 * rem;
		return { left: 0, top, below: below + sheet };
	});
	$effect(() => {
		renderer.covered = phone.current && !!page && shown.size === 'full';
		renderer.hide(hidden);
	});

	/** The first moment history has from a year on. */
	const moment = (to: number) => Math.min(doc.years, Math.ceil(to / doc.step) * doc.step);
	const turn = (to: number) => {
		playing = false;
		year = moment(to);
	};
	const play = (story: Story) => {
		leave();
		playing = false;
		shown.close();
		film = story;
	};

	/** Each page that is open, and a film, has an entry in the browser's history: so the phone's gesture to go back closes it, and only from the plain map leaves the world. */
	const deep = $derived(film ? 1 : shown.bare ? 0 : shown.pages.length);
	const held = $derived(address.state.deep ?? 0);
	$effect(() => {
		const from = untrack(() => held);
		if (deep < from) return window.history.go(deep - from);
		const here = resolve(`w/${seed}${location.hash as `#${string}`}`);
		for (let n = from + 1; n <= deep; n++)
			void goto(here, { shallow: true, state: { deep: n }, persistState: true });
	});
	let before = 0;
	$effect(() => {
		const gone = held < before;
		before = held;
		untrack(() => {
			if (!gone || held >= deep) return;
			if (film) film = null;
			else shown.back(held);
		});
	});

	/** Where one was, and when, before each journey. */
	let trips = $state.raw<[View, number][]>([]);
	const leave = () => {
		if (view) trips = [...trips.slice(-20), [view, year]];
	};
	function back() {
		const [there, then] = trips.at(-1)!;
		trips = trips.slice(0, -1);
		turn(then);
		renderer.show(there);
	}

	/** Goes to a place, right up to a spot if one is told, in `to` or the year shown, and says what it is; to a battle in the year it is fought. */
	async function go({ x, y, mpp, spot }: Way, to = year, about?: Page) {
		const battle = spot?.startsWith('battles/') ? Number(spot.slice(8)) : -1;
		leave();
		turn(battle < 0 ? to : doc.wars[battle].battle[0]);
		search?.blur();
		// On a phone the map comes first; elsewhere a list of what happened stays beside it.
		if (about && (phone.current || page?.kind !== 'atlas' || about.kind === 'place'))
			shown.open(about, phone.current ? 'peek' : 'half', page?.kind === 'atlas');
		else if (phone.current && page) shown.size = 'peek';
		await tick(); // the sheet has moved
		const at = spot ? await loadSpot(world.seed, spot) : [];
		if (at.length && battle >= 0) return renderer.watch(at, battle);
		if (at.length) [x, y, mpp] = [at[0], at[1], spot!.startsWith('lakes') ? 4 : 0.3];
		renderer.visit(x, y, mpp);
	}
	/** Goes to the battle of a war, whose sign on the map was tapped. */
	export function fight(war: number) {
		const { battle, attacker, defender } = doc.wars[war];
		const h = all.find(({ spot, year: when }) => spot === `battles/${war}` && when === battle[0]);
		if (h) happened(h);
		else
			void go({ ...middle(battle[1]), spot: `battles/${war}` }, battle[0], {
				kind: 'here',
				title: inYear(history, battle[0]),
				text: `${doc.realms[attacker].name} and ${doc.realms[defender].name} at war`,
				cell: battle[1]
			});
	}
	const middle = (cell: number) => ({ x: sites[2 * cell], y: sites[2 * cell + 1], mpp: 60 });
	const happened = (h: Happening) =>
		void go({ ...middle(h.cell), spot: h.spot }, h.year, {
			kind: 'here',
			title: inYear(history, h.year),
			text: tell(h, h.to ?? h.year),
			cell: h.cell
		});
	const step = (by: 1 | -1) => {
		const next =
			by > 0
				? steps.find((h) => moment(h.year) > year)
				: steps.findLast((h) => moment(h.year) < year);
		if (next) happened(next);
	};

	/** The town nearest to the middle of the view, once close, and whose land that is. */
	const here = $derived.by(() => {
		if (!view || view[2] > 150) return null;
		const [x, y] = view;
		const cell = cellOf(world.mesh, { x, y });
		if (Math.hypot(sites[2 * cell] - x, sites[2 * cell + 1] - y) > 10) return null; // out at sea
		const far = (town: City) => Math.hypot(town.x - x, town.y - y);
		const [near] = places.toSorted((a, b) => far(a) - far(b));
		const close = near && far(near) < 8;
		const land = now.realm[cell] < 0 ? '' : doc.realms[now.realm[cell]].name;
		return {
			cell: close ? near.cell : cell,
			name: [close ? `${far(near) < 1.5 ? '' : 'Near '}${near.name}` : '', land || 'Free land']
				.filter(Boolean)
				.join(' · ')
		};
	});

	let saved = $state.raw(kept<Saved[]>('saved', []));
	const hold = (places: Saved[]) => keep('saved', (saved = places));
	/** What the star would save this as, or did; '' if there is nothing to save. */
	const called = $derived.by(() => {
		if (page?.kind === 'here') return page.text;
		if (page?.kind !== 'place') return '';
		const realm = now.realm[page.cell];
		const land = realm < 0 ? 'A place' : doc.realms[realm].name;
		return `${names.get(page.cell) ?? land}, ${inYear(history, year).toLowerCase()}`;
	});
	const star = $derived(saved.find((s) => s.name === called && s.seed === seed));
	function visitSaved(place: Saved) {
		const [x, y, mpp, pitch, bearing, then = doc.years] = place.hash
			.slice(1)
			.split(',')
			.map(Number);
		if (place.seed !== seed)
			return void location.replace(`/w/${encodeURIComponent(place.seed)}${place.hash}`);
		leave();
		turn(then);
		renderer.show([x, y, mpp, pitch, bearing]);
		if (phone.current) shown.close();
	}

	const LABELS = {
		atlas: 'Atlas',
		look: 'How it looks',
		menu: 'Menu',
		place: 'This place',
		here: 'Here',
		chronicle: 'Chronicle',
		family: 'Family tree'
	};
	const tab = (name: (typeof TABS)[number]) => {
		if (page?.kind === 'atlas' && shown.tab === name && !shown.query) return shown.close();
		[shown.tab, shown.query, shown.top] = [name, '', 0];
		shown.open({ kind: 'atlas' });
	};

	const keys: Record<string, () => void> = {
		Escape: () => (shown.bare ? shown.strip(false) : shown.back()),
		' ': () => (playing = !playing),
		',': () => step(-1),
		'.': () => step(1),
		'0': () => renderer.fit(),
		h: () => shown.strip(!shown.bare),
		'/': () => search?.focus()
	};
	function pressed(e: KeyboardEvent) {
		const at = e.target as HTMLElement;
		if (film || e.ctrlKey || e.metaKey || e.altKey || !keys[e.key]) return;
		if (e.key === 'Escape') at.blur();
		else if (at.matches(e.key === ' ' ? 'input, select, button' : 'input, select')) return;
		e.preventDefault();
		keys[e.key]();
	}
</script>

<svelte:window onkeydown={pressed} />

{#if film}
	<Film
		story={film}
		seed={world.seed}
		{history}
		{towns}
		{renderer}
		bind:year
		close={() => (film = null)}
	/>
{:else if shown.bare}
	<div class="bare">
		{#if playing}<p class="pill">{inYear(history, year)}</p>{/if}
		<Buttons {shown} {view} {renderer} />
	</div>
{:else}
	<header>
		<div class="search paper">
			<button
				type="button"
				onclick={() => shown.toggle('menu')}
				aria-label="Menu"
				aria-expanded={page?.kind === 'menu'}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
			</button>
			<input
				type="search"
				bind:this={search}
				bind:value={shown.query}
				onfocus={() => shown.open({ kind: 'atlas' }, 'full')}
				placeholder="Search this world"
				aria-label="Search the world"
				enterkeyhint="search"
				onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
			/>
		</div>
		<nav class="paper" aria-label="Lists">
			{#each TABS as name (name)}
				<button
					type="button"
					aria-pressed={page?.kind === 'atlas' && shown.tab === name && !shown.query}
					onclick={() => tab(name)}
				>
					{name}
				</button>
			{/each}
		</nav>
	</header>

	{#if !(phone.current && page && shown.size !== 'peek')}
		<div style:--sheet="{tall}px">
			<Buttons {shown} {view} {renderer} back={trips.length ? back : undefined} />
		</div>
	{/if}

	{#if page}
		{#snippet also()}
			{#if called}
				<button
					type="button"
					aria-pressed={!!star}
					aria-label={star ? 'Forget this place' : 'Save this place'}
					onclick={() =>
						hold(
							star
								? saved.filter((s) => s !== star)
								: [{ seed, name: called, hash: location.hash }, ...saved]
						)}
				>
					<svg viewBox="0 0 24 24" class:kept={star} aria-hidden="true">
						<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8Z" />
					</svg>
				</button>
			{/if}
		{/snippet}
		<Sheet {shown} label={LABELS[page.kind]} {also} bind:tall>
			{#if page.kind === 'atlas'}
				<Atlas
					{shown}
					{world}
					{history}
					{now}
					{towns}
					{summits}
					{places}
					{all}
					{great}
					{go}
					visit={happened}
					{turn}
					{play}
				/>
			{:else if page.kind === 'look'}
				<Look {shown} />
			{:else if page.kind === 'menu'}
				<Menu
					{seed}
					{world}
					{renderer}
					{saved}
					visit={visitSaved}
					drop={(place) => hold(saved.filter((s) => s !== place))}
				/>
			{:else if page.kind === 'here'}
				{@const { cell, title, text } = page}
				<div class="page">
					<h2>{title}</h2>
					<p>{text}</p>
					<div class="choices">
						<button type="button" onclick={() => shown.open({ kind: 'place', cell }, 'half', true)}>
							About this place
						</button>
					</div>
				</div>
			{:else if page.kind === 'place'}
				{@const { cell } = page}
				{#key cell}
					<Place
						{shown}
						{world}
						{history}
						{now}
						{cell}
						town={inTown(now, cell) ? names.get(cell) : undefined}
						visit={(spot: string) => void go({ ...middle(cell), spot })}
					/>
				{/key}
			{:else if page.kind === 'chronicle'}
				<Chronicle {history} {all} {now} realm={page.realm} visit={happened} />
			{:else if page.kind === 'family'}
				<Family {history} {now} realm={page.realm} />
			{/if}
		</Sheet>
	{/if}

	{#if waiting && !(phone.current && page)}
		<p class="pill" class:beside={page} role="status">Loading the land here…</p>
	{:else if here && !page}
		<button
			type="button"
			class="pill"
			onclick={() => shown.open({ kind: 'place', cell: here.cell })}
		>
			{here.name}
		</button>
	{/if}
{/if}
{#if !film}
	<!-- Time goes on when it isn't shown. -->
	<div hidden={shown.bare}>
		<Time
			{history}
			{now}
			{turn}
			{step}
			headline={typeof headline === 'string' ? headline : tell(headline, year)}
			tell={() => (typeof headline === 'string' ? tab('Now') : happened(headline))}
			bind:year
			bind:playing
		/>
	</div>
{/if}

<style>
	header {
		position: absolute;
		z-index: 3;
		top: calc(0.5rem + env(safe-area-inset-top));
		left: max(0.75rem, env(safe-area-inset-left));
		right: max(0.75rem, env(safe-area-inset-right));
		display: flex;
		gap: 0.4rem;
		pointer-events: none; /* but for what stands in it */
	}
	header > * {
		pointer-events: auto;
		height: 2.9rem;
		border-radius: 1.5rem;
		overflow: hidden;
	}
	svg {
		width: 1.5rem;
		vertical-align: middle;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.7;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.search {
		display: flex;
		width: 25rem;
	}
	.search button {
		width: 3.1rem;
		padding: 0;
	}
	.search input {
		flex: 1;
		min-width: 0;
		padding: 0 1rem 0 0.2rem;
		font: inherit;
		font-size: 1.05rem;
		color: inherit;
		background: none;
		border: 0;
		outline: none;
	}
	.search input::-webkit-search-cancel-button {
		filter: grayscale(1);
	}
	.search:has(input:focus) {
		border-color: var(--accent);
	}
	nav {
		display: flex;
	}
	nav button {
		flex: auto;
		padding: 0 0.55rem;
		border-radius: inherit;
	}
	nav button[aria-pressed='true'] {
		color: var(--parchment);
		background: var(--accent);
	}
	.bare {
		--bar: env(safe-area-inset-bottom, 0px);
		opacity: 0.85;
	}
	/* In the middle of what the sheet leaves. */
	.beside {
		left: calc(50% + 12.9rem);
	}
	.kept {
		fill: var(--accent);
		stroke: var(--accent);
	}
	@media (max-width: 900px) and (orientation: portrait) {
		header {
			flex-direction: column;
			gap: 0.3rem;
		}
		.search {
			width: auto;
		}
		nav button {
			padding: 0;
		}
	}
</style>
