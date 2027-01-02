<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { kept, type Visited } from '#lib/data/kept.ts';
	import { parseSeed, randomSeed, SEED_RULE } from '#lib/data/world.ts';

	let seedText = $state('');
	let invalid = $derived(seedText.trim() !== '' && parseSeed(seedText.trim()) === null);

	let worlds = $state.raw<Visited[]>([]);
	$effect(() => void (worlds = kept('worlds', []))); // not while the page is built

	function forge(event: SubmitEvent) {
		event.preventDefault();
		const text = seedText.trim();
		const seed = text === '' ? String(randomSeed()) : parseSeed(text);
		if (seed !== null) void goto(resolve('/w/[seed]', { seed: encodeURIComponent(seed) }));
	}
</script>

<main>
	<h1>Chronicler</h1>
	<p class="pitch">
		A world made from a number, and all that happened there in 10,000 years: how its peoples
		settled, quarrelled, traded, built and fell. Nobody wrote it. Fly down to any street, in any
		year.
	</p>

	<form onsubmit={forge}>
		<button type="submit" class="forge">Forge a World</button>
		<label>
			<span>from</span>
			<input
				bind:value={seedText}
				placeholder="any number or word"
				aria-label="Seed (optional)"
				aria-invalid={invalid}
				autocomplete="off"
			/>
		</label>
		{#if invalid}<p class="error">{SEED_RULE}</p>{/if}
	</form>

	<small>Drag to move, pinch to zoom, slide two fingers up to look across the land.</small>

	{#if worlds.length}
		<nav aria-label="Worlds you have been to">
			<h2>Go back to</h2>
			{#each worlds as { seed, kind } (seed)}
				<a href={resolve('/w/[seed]', { seed: encodeURIComponent(seed) })}>
					{seed} <small>{kind.replaceAll('-', ' ')}</small>
				</a>
			{/each}
		</nav>
	{/if}
</main>

<style>
	main {
		min-height: 100dvh;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 1.1rem;
		padding: 2rem max(1.25rem, env(safe-area-inset-left));
		text-align: center;
		text-wrap: balance;
		color: #f7eeda;
		text-shadow: 0 1px 8px rgb(0 0 0 / 0.75);
		background:
			linear-gradient(rgb(20 15 10 / 0.5), rgb(20 15 10 / 0.25) 45%, rgb(20 15 10 / 0.72)),
			url('/world.jpg') center / cover;
	}
	h1 {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(2.75rem, 11vw, 5.5rem);
		letter-spacing: 0.06em;
	}
	.pitch {
		max-width: 34rem;
		margin: 0 0 0.75rem;
		font-size: 1.25rem;
		line-height: 1.5;
	}
	form {
		display: grid;
		justify-items: center;
		gap: 0.9rem;
	}
	.forge {
		padding: 0.85rem 2.4rem;
		font-family: var(--font-display);
		font-size: 1.25rem;
		letter-spacing: 0.06em;
		color: var(--parchment);
		background: var(--accent);
		border: 1px solid rgb(239 227 200 / 0.5);
		border-radius: 2rem;
		box-shadow: 0 4px 18px rgb(0 0 0 / 0.45);
	}
	.forge:hover {
		background: #92392a;
	}
	label {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		font-style: italic;
	}
	input {
		width: 12.5rem;
		height: 2.75rem;
		padding: 0 1rem;
		font: inherit;
		font-size: 1rem;
		font-style: normal;
		color: var(--ink);
		background: rgb(243 233 211 / 0.94);
		border: 1px solid transparent;
		border-radius: 1.2rem;
	}
	input[aria-invalid='true'] {
		border-color: var(--accent);
	}
	.error {
		margin: 0;
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.5rem;
		max-width: 38rem;
		margin-top: 1rem;
	}
	h2 {
		width: 100%;
		margin: 0;
		font-family: var(--font-display);
		font-size: 1rem;
		font-weight: 500;
	}
	nav a {
		padding: 0.7rem 1rem;
		color: var(--ink);
		text-decoration: none;
		text-shadow: none;
		background: rgb(243 233 211 / 0.94);
		border-radius: 1.2rem;
	}
	nav small {
		color: var(--ink-faded);
	}
	/* A phone on its side. */
	@media (max-height: 500px) {
		main {
			gap: 0.6rem;
			padding-block: 0.75rem;
		}
		h1 {
			font-size: 2.5rem;
		}
		.pitch {
			margin: 0;
			font-size: 1.1rem;
			line-height: 1.35;
		}
	}
</style>
