<script lang="ts">
	import { untrack } from 'svelte';
	import {
		AGES,
		count,
		inYear,
		placeOf,
		yearAt,
		type History,
		type Moment
	} from '#lib/data/history.ts';

	/** The time bar: what year it is, how to get to another, and what is happening. */
	let {
		history,
		now,
		headline,
		year = $bindable(),
		playing = $bindable(),
		turn,
		tell,
		step
	}: {
		history: History;
		now: Moment;
		/** What matters most this year. */
		headline: string;
		year: number;
		playing: boolean;
		/** Goes to a year. */
		turn: (year: number) => void;
		/** Shows what is happening. */
		tell: () => void;
		/** Goes to the next great event, or with -1 to the last one. */
		step: (by: 1 | -1) => void;
	} = $props();

	/** Seconds all of it takes to play, and what each pace is called. */
	const PACES = [
		[90, '1×'],
		[30, '3×'],
		[360, '¼×']
	] as const;
	let pace = $state(0);
	let asking = $state(false);

	const { doc, ages, dawn } = $derived(history);
	const age = $derived(ages.findLastIndex((from) => from <= year));
	const alive = $derived(now.people.reduce((sum, n) => sum + n, 0));
	const warmth = $derived(doc.warmth[Math.floor(year / doc.frame)]);
	const marks = $derived(
		ages
			.map(
				(from) =>
					`linear-gradient(var(--ink), var(--ink)) ${100 * placeOf(history, from)}% 100% / 1px 45% no-repeat`
			)
			.join()
	);
	/** How many people there were all along, drawn behind the slider. */
	const crowd = $derived.by(() => {
		const all = history.alive();
		const most = Math.max(...all);
		return all
			.map(
				(n, i) =>
					`${(100 * placeOf(history, i * doc.frame)).toFixed(2)} ${(10 - (9 * n) / most).toFixed(2)}`
			)
			.join('L');
	});

	$effect(() => {
		if (!playing) return;
		// Only where it starts from: to start anew each year would lose what lies between its steps, and with it the pace.
		const from = untrack(() => year);
		let place = from === doc.years ? 0 : placeOf(history, from);
		let last = performance.now();
		const timer = setInterval(() => {
			const time = performance.now();
			place = Math.min(1, place + (time - last) / 1000 / PACES[pace][0]);
			last = time;
			year = yearAt(history, place);
			if (place === 1) playing = false;
		}, 100);
		return () => clearInterval(timer);
	});

	function ask(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault();
		const to = Number(new FormData(e.currentTarget).get('year'));
		asking = false;
		if (Number.isFinite(to)) turn(Math.max(0, dawn + to));
	}
	const focus = (input: HTMLInputElement) => input.select();
</script>

<div class="time paper" role="group" aria-label="Time">
	<button
		type="button"
		class="play"
		onclick={() => (playing = !playing)}
		aria-label={playing ? 'Pause' : 'Play'}
	>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d={playing ? 'M7 5h3v14H7ZM14 5h3v14h-3Z' : 'M8 5v14l11-7Z'} />
		</svg>
	</button>
	{#if asking}
		<form onsubmit={ask}>
			<label>
				Go to year
				<input
					type="number"
					name="year"
					value={Math.max(1, year - dawn)}
					min={-dawn}
					max={doc.years - dawn}
					inputmode="numeric"
					{@attach focus}
					onblur={() => setTimeout(() => (asking = false), 200)}
				/>
			</label>
			<button type="submit">Go</button>
		</form>
	{:else}
		<button
			type="button"
			class="year"
			onclick={() => ([playing, asking] = [false, true])}
			title="Go to a year"
		>
			<strong>
				{year > dawn ? 'Year ' : ''}{Math.abs(year - dawn).toLocaleString('en-US')}{year > dawn
					? ''
					: ' years'}
			</strong>
			<small>
				{#if year > dawn}{AGES[age].age}{:else}before the realms{/if}<i>
					{#if Math.abs(warmth) > 0.4}, {warmth < 0 ? 'cold' : 'warm'} years{/if} · {count(alive)} people
				</i>
			</small>
		</button>
		<div class="news">
			<button type="button" onclick={() => step(-1)} aria-label="The great event before">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h2v14H7ZM19 5v14L10 12Z" /></svg>
			</button>
			<button
				type="button"
				class="headline"
				onclick={tell}
				aria-label="What is happening: {headline}"
			>
				<span>{headline || 'What is happening'}</span>
			</button>
			<button type="button" onclick={() => step(1)} aria-label="The next great event">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5h2v14h-2ZM5 5v14l9-7Z" /></svg>
			</button>
		</div>
	{/if}
	<div class="line">
		<svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
			<path d="M0 10L{crowd}L100 10Z" />
		</svg>
		<input
			type="range"
			min="0"
			max="1"
			step="0.0005"
			value={placeOf(history, year)}
			oninput={(e) => turn(yearAt(history, e.currentTarget.valueAsNumber))}
			style:--ages={marks}
			aria-label="Year"
			aria-valuetext="{inYear(history, year)}, {AGES[age].age}"
		/>
	</div>
	<button
		type="button"
		class="pace"
		onclick={() => (pace = (pace + 1) % PACES.length)}
		aria-label="Speed: {PACES[pace][1]}"
	>
		<span>{PACES[pace][1]}</span>
	</button>
</div>

<style>
	/* One row; on a phone held upright, when and what above, and the line to drag below. */
	.time {
		position: absolute;
		z-index: 3;
		left: max(0.75rem, env(safe-area-inset-left));
		right: max(0.75rem, env(safe-area-inset-right));
		bottom: calc(0.5rem + env(safe-area-inset-bottom));
		max-width: 80rem;
		margin-inline: auto;
		display: grid;
		grid-template-columns: 2.75rem auto minmax(0, 1fr) minmax(0, 1.2fr) 2.75rem;
		grid-auto-flow: column;
		align-items: center;
		column-gap: 0.4rem;
		padding: 0.2rem 0.5rem;
	}
	button {
		min-width: 2.75rem;
		min-height: 2.75rem;
		padding: 0;
	}
	.play {
		color: var(--parchment);
		background: var(--accent);
		border-radius: 50%;
		aspect-ratio: 1;
	}
	.play svg {
		width: 1.8rem;
		fill: currentColor;
		vertical-align: middle;
	}
	.year {
		line-height: 1.2;
		text-align: left;
		white-space: nowrap;
	}
	.year strong {
		display: block;
		font-family: var(--font-display);
		font-size: 1.05rem;
		font-variant-numeric: tabular-nums;
		text-decoration: underline dotted 1px;
		text-underline-offset: 0.2em;
	}
	.year i {
		font-style: normal;
	}
	form {
		grid-column: span 2;
		display: flex;
		gap: 0.5rem;
	}
	form input {
		width: 6rem;
		margin-left: 0.3rem;
		height: 2.75rem;
		font: inherit;
		font-size: 1rem; /* smaller, and a phone zooms in on it */
		color: inherit;
		background: rgb(255 250 235 / 0.8);
		border: 1px solid var(--ink-faded);
	}
	form button {
		padding: 0 0.8rem;
		color: var(--parchment);
		background: var(--accent);
		border-radius: 1.4rem;
	}
	.pace span {
		display: inline-block;
		width: 2.4rem;
		padding: 0.3rem 0;
		font: 0.8rem var(--font-ui);
		border: 1px solid var(--ink-faded);
		border-radius: 1rem;
	}
	.line {
		position: relative;
		height: 2.75rem;
	}
	.line svg {
		position: absolute;
		inset: 0.3rem 0 auto;
		width: 100%;
		height: 1.8rem;
		fill: var(--ink-faded);
		opacity: 0.35;
	}
	.line input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		appearance: none;
		background: transparent;
		cursor: pointer;
		touch-action: none;
	}
	/* A ruled line with a mark where each age begins. */
	.line input::-webkit-slider-runnable-track {
		height: 1.45rem;
		border-bottom: 2px solid var(--ink);
		background: var(--ages);
	}
	.line input::-moz-range-track {
		height: 1.45rem;
		border-bottom: 2px solid var(--ink);
		background: var(--ages);
	}
	.line input::-webkit-slider-thumb {
		appearance: none;
		width: 1.35rem;
		height: 1.35rem;
		margin-top: 0.75rem;
		border: 2px solid var(--parchment);
		border-radius: 50%;
		background: var(--accent);
		box-shadow: 0 1px 3px rgb(59 47 36 / 0.5);
	}
	.line input::-moz-range-thumb {
		width: 1.1rem;
		height: 1.1rem;
		border: 2px solid var(--parchment);
		border-radius: 50%;
		background: var(--accent);
	}
	.news {
		display: flex;
		align-items: center;
	}
	.news svg {
		width: 1.2rem;
		fill: currentColor;
		vertical-align: middle;
	}
	.headline {
		flex: 1;
		min-width: 0;
		font-size: 0.95rem;
		font-style: italic;
		line-height: 1.2;
		text-wrap: balance;
	}
	.headline span {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	@media (max-width: 900px) {
		.year i {
			display: none;
		}
	}
	@media (max-width: 900px) and (orientation: portrait) {
		.time {
			inset: auto 0 0;
			height: var(--bar);
			grid-template: 1fr 1fr / 2.75rem auto minmax(0, 1fr) 2.75rem;
			border-width: 1px 0 0;
			border-radius: 0;
			padding-bottom: calc(0.2rem + env(safe-area-inset-bottom));
		}
		.year {
			grid-area: 1 / 1 / 2 / 3;
		}
		.news {
			grid-area: 1 / 3 / 2 / 5;
		}
		form {
			grid-area: 1 / 1 / 2 / 5;
		}
		.line {
			grid-area: 2 / 2 / 3 / 4;
		}
	}
</style>
