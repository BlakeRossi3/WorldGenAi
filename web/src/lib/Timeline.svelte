<script lang="ts">
	import type { WorldDocument } from '#lib/data/contract.ts';
	import {
		AGES,
		count,
		GIFTS,
		HERDS,
		HOMES,
		METALS,
		news,
		placeOf,
		REASONS,
		RENOWN,
		REVERES,
		rulerOf,
		trades,
		woodUse,
		yearAt,
		type History
	} from '#lib/data/history.ts';
	import type { MapRenderer } from '#lib/render/MapRenderer.ts';

	let {
		world,
		history,
		renderer,
		year = $bindable(),
		cell = $bindable()
	}: {
		world: WorldDocument;
		history: History;
		renderer: MapRenderer;
		year: number;
		/** The cell asked about, or -1. */
		cell: number;
	} = $props();

	/** Seconds an age takes to play. */
	const PACE = 14;
	let playing = $state(false);
	const { doc, ages } = $derived(history);
	const now = $derived(history.at(year));
	const age = $derived(ages.findLastIndex((from) => from <= year));
	const alive = $derived(now.people.reduce((sum, n) => sum + n, 0));
	const headline = $derived(news(history, year));

	$effect(() => renderer.tell(history, now));
	$effect(() => {
		if (!playing) return;
		let place = year === doc.years ? 0 : placeOf(history, year);
		let last = performance.now();
		const timer = setInterval(() => {
			const time = performance.now();
			place = Math.min(1, place + (time - last) / 1000 / PACE / ages.length);
			last = time;
			year = yearAt(history, place);
			if (place === 1) playing = false;
		}, 100);
		return () => clearInterval(timer);
	});

	const here = $derived.by(() => {
		if (cell < 0 || world.mesh.water[cell]) return null;
		const { mesh } = world;
		const [people, craft, id] = [now.people[cell], now.craft[cell], now.realm[cell]];
		const realm = doc.realms[id];
		let [cells, subjects] = [0, 0];
		if (realm)
			now.realm.forEach((r, c) => {
				if (r === id) [cells, subjects] = [cells + 1, subjects + now.people[c]];
			});
		const biome = mesh.biome[cell];
		const wood = woodUse(mesh.temperature[cell], craft);
		return {
			people,
			craft: Math.min(5, Math.floor(craft)),
			id,
			realm,
			ruler: realm && rulerOf(realm, year),
			cells,
			subjects,
			faith: doc.faiths[now.faith[cell]],
			wars: realm ? history.wars(year, id) : [],
			mines: doc.mines.filter((m) => m.cell === cell && m.opened <= year && m.closed >= year),
			trees: now.trees[cell],
			standing: now.trees[cell] / history.first.trees[cell],
			wood: wood * people,
			herds: HERDS[biome],
			trades: trades(craft, [2, 7, 8, 9].includes(biome), wood)
		};
	});
	const name = (realm: number) => doc.realms[realm].name;
</script>

{#if here}
	<section class="card" aria-label="This place in {year}">
		<button type="button" class="close" onclick={() => (cell = -1)} aria-label="Close">×</button>
		{#if here.realm}
			<h2>{here.realm.name}</h2>
			<p>
				Founded in {here.realm.founded} by {here.realm.rulers[0].name}{#if here.realm.parent >= 0},
					when it broke away from {name(here.realm.parent)} over {REASONS[here.realm.reason]}{/if}.
				Known for {RENOWN[here.realm.renown]}.
			</p>
			<p>
				Ruled by <strong>{here.ruler.name}</strong> since {here.ruler.from}{#if here.ruler.rose},
					who rose against {REASONS[here.ruler.rose]}{/if}, {GIFTS[here.ruler.gift]}.
			</p>
			{#each here.wars.slice(0, 3) as war (war)}
				<p class="war">
					{#if war.attacker === here.id}
						At war with {name(war.defender)} since {war.from}, begun by {rulerOf(
							here.realm,
							war.from
						).name} for {REASONS[war.reason]}.
					{:else}
						Attacked by {name(war.attacker)} since {war.from}: {rulerOf(
							doc.realms[war.attacker],
							war.from
						).name} wants {REASONS[war.reason]}.
					{/if}
				</p>
			{/each}
		{:else}
			<h2>{here.people > 0 ? AGES[here.craft].people : 'Empty land'}</h2>
			<p>{here.people > 0 ? 'No one rules here.' : 'No one lives here.'}</p>
		{/if}
		<dl>
			{#if here.realm}
				<dt>Realm</dt>
				<dd>{count(here.subjects)} people, {count(here.cells * 228)} km²</dd>
			{/if}
			{#if here.people > 0}
				<dt>Here</dt>
				<dd>{count(here.people)} people in 228 km²</dd>
				<dt>Of 100</dt>
				<dd>{here.trades.map(([what, n]) => `${n} ${what}`).join(', ')}</dd>
				{#if here.craft && here.herds}
					<dt>Animals</dt>
					<dd>{here.herds}</dd>
				{/if}
				<dt>Homes</dt>
				<dd>
					{HOMES[here.craft][0]}{#if here.craft}, about {HOMES[here.craft][1]} trees each{/if}
				</dd>
				<dt>Wood</dt>
				<dd>{count(here.wood)} trees’ worth a year</dd>
			{/if}
			<dt>Trees</dt>
			<dd>
				{#if history.first.trees[cell]}{count(here.trees)} standing, {Math.round(
						100 * here.standing
					)}% of the old forest{:else}hardly any grow here{/if}
			</dd>
			{#each here.mines as mine (mine)}
				<dt>Mine</dt>
				<dd>{METALS[mine.metal]}, since {mine.opened}</dd>
			{/each}
			{#if here.people > 0 && here.faith}
				<dt>Faith</dt>
				<dd>{here.faith.name}, of {REVERES[here.faith.reveres]}</dd>
			{/if}
		</dl>
	</section>
{/if}
<div class="time" role="group" aria-label="Time">
	<button
		type="button"
		onclick={() => (playing = !playing)}
		aria-label={playing ? 'Pause' : 'Play'}
	>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d={playing ? 'M7 5h3v14H7ZM14 5h3v14h-3Z' : 'M8 5v14l11-7Z'} />
		</svg>
	</button>
	<div class="when">
		<p>
			<strong>Year {year.toLocaleString('en-US')}</strong>
			<span>{AGES[age].age} · {count(alive)}<i>&nbsp;people</i></span>
		</p>
		<input
			type="range"
			min="0"
			max="1"
			step="0.0005"
			value={placeOf(history, year)}
			oninput={(e) => {
				playing = false;
				year = yearAt(history, e.currentTarget.valueAsNumber);
			}}
			style:--ages={ages.length}
			aria-label="Year"
			aria-valuetext="Year {year}, {AGES[age].age}"
		/>
		<p class="news" aria-live="off">{headline}</p>
	</div>
</div>

<style>
	.time,
	.card {
		position: absolute;
		color: var(--ink);
		background: rgb(239 227 200 / 0.94);
		border: 1px solid var(--ink-faded);
		box-shadow: 0 2px 10px rgb(59 47 36 / 0.15);
	}
	p {
		margin: 0;
	}
	.time {
		left: 0.75rem;
		right: 0.75rem;
		bottom: 0.75rem;
		max-width: 60rem;
		margin-inline: auto;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.5rem 0.9rem 0.4rem 0.6rem;
	}
	.time button {
		flex: none;
		width: 2.75rem;
		height: 2.75rem;
		padding: 0;
		color: var(--parchment);
		background: var(--accent);
		border: 0;
		border-radius: 50%;
		cursor: pointer;
	}
	.time svg {
		width: 1.75rem;
		fill: currentColor;
		vertical-align: middle;
	}
	.when {
		flex: 1;
		min-width: 0;
	}
	.when p {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0 0.75rem;
		font-size: 0.95rem;
	}
	.when strong {
		font-family: var(--font-display);
		font-variant-numeric: tabular-nums;
	}
	.when .news {
		display: block;
		height: 1.35em;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-style: italic;
	}
	input {
		display: block;
		width: 100%;
		height: 1.75rem;
		margin: 0;
		appearance: none;
		background: transparent;
		cursor: pointer;
		touch-action: none;
	}
	/* A ruled line with a mark where each age begins. */
	input::-webkit-slider-runnable-track {
		height: 0.7rem;
		border-bottom: 2px solid var(--ink);
		background: repeating-linear-gradient(
			90deg,
			var(--ink) 0 1px,
			transparent 1px calc(100% / var(--ages))
		);
	}
	input::-moz-range-track {
		height: 0.7rem;
		border-bottom: 2px solid var(--ink);
		background: repeating-linear-gradient(
			90deg,
			var(--ink) 0 1px,
			transparent 1px calc(100% / var(--ages))
		);
	}
	input::-webkit-slider-thumb {
		appearance: none;
		width: 1.1rem;
		height: 1.1rem;
		margin-top: 0.1rem;
		border: 2px solid var(--parchment);
		border-radius: 50%;
		background: var(--accent);
	}
	input::-moz-range-thumb {
		width: 0.9rem;
		height: 0.9rem;
		border: 2px solid var(--parchment);
		border-radius: 50%;
		background: var(--accent);
	}
	.card {
		left: 0.75rem;
		bottom: 7.5rem;
		width: 22rem;
		max-width: calc(100% - 5.5rem);
		max-height: calc(100% - 12rem);
		overflow: auto;
		padding: 0.6rem 0.9rem 0.8rem;
		font-size: 0.95rem;
		line-height: 1.35;
	}
	.when i {
		font-style: normal;
	}
	@media (max-width: 640px) {
		.when i {
			display: none;
		}
		.when span,
		.when .news {
			font-size: 0.85rem;
		}
		.card {
			max-height: 40%;
		}
	}
	.card p + p {
		margin-top: 0.35rem;
	}
	h2 {
		margin: 0 1.5rem 0.2rem 0;
		font-family: var(--font-display);
		font-size: 1.1rem;
	}
	.war {
		color: var(--accent);
	}
	.close {
		position: absolute;
		top: 0;
		right: 0;
		width: 2.5rem;
		height: 2.5rem;
		font-size: 1.4rem;
		color: var(--ink);
		background: none;
		border: 0;
		cursor: pointer;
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
