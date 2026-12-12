<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { parseSeed, randomSeed } from '#lib/data/world.ts';

	let seedText = $state('');
	let invalid = $derived(seedText.trim() !== '' && parseSeed(seedText.trim()) === null);

	function forge(event: SubmitEvent) {
		event.preventDefault();
		const text = seedText.trim();
		const seed = text === '' ? randomSeed() : parseSeed(text);
		if (seed !== null) void goto(resolve('/w/[seed]', { seed: String(seed) }));
	}
</script>

<main>
	<p class="eyebrow">An emergent-history world engine</p>
	<h1>Chronicler</h1>
	<p class="pitch">
		Press a button. Get a continent, its noble houses, and five hundred years of feuds, successions
		and wars that nobody wrote.
	</p>

	<form onsubmit={forge}>
		<button type="submit" class="forge">Forge a World</button>
		<label>
			<span>Seed (optional)</span>
			<input
				bind:value={seedText}
				inputmode="numeric"
				placeholder="random"
				aria-invalid={invalid}
				autocomplete="off"
			/>
		</label>
		{#if invalid}<p class="error">A seed is a whole number from 0 to 4294967295.</p>{/if}
	</form>
</main>

<style>
	main {
		min-height: 100dvh;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 1rem;
		padding: 2rem;
		text-align: center;
		background:
			radial-gradient(ellipse at center, transparent 55%, rgb(120 90 50 / 0.25)), var(--parchment);
	}
	.eyebrow {
		margin: 0;
		font-family: var(--font-ui);
		font-size: 0.75rem;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--ink-faded);
	}
	h1 {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(2.75rem, 9vw, 5.5rem);
		letter-spacing: 0.08em;
	}
	.pitch {
		max-width: 34rem;
		margin: 0 0 1rem;
		font-size: 1.25rem;
		font-style: italic;
		line-height: 1.5;
	}
	form {
		display: grid;
		justify-items: center;
		gap: 0.75rem;
	}
	.forge {
		font-family: var(--font-display);
		font-size: 1.25rem;
		letter-spacing: 0.1em;
		padding: 0.8rem 2.2rem;
		color: var(--parchment);
		background: var(--ink);
		border: 1px solid var(--ink);
		box-shadow:
			0 0 0 3px var(--parchment),
			0 0 0 4px var(--ink);
		cursor: pointer;
		transition: background 120ms;
	}
	.forge:hover {
		background: var(--accent);
	}
	label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-family: var(--font-ui);
		font-size: 0.85rem;
		color: var(--ink-faded);
	}
	input {
		width: 9rem;
		padding: 0.35rem 0.5rem;
		font: inherit;
		color: var(--ink);
		background: transparent;
		border: none;
		border-bottom: 1px solid var(--ink-faded);
		text-align: center;
	}
	input[aria-invalid='true'] {
		border-bottom-color: var(--accent);
	}
	.error {
		margin: 0;
		font-family: var(--font-ui);
		font-size: 0.8rem;
		color: var(--accent);
	}
</style>
