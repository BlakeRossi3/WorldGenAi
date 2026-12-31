<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { WorldDocument } from '#lib/data/contract.ts';
	import type { Saved } from '#lib/data/kept.ts';
	import { parseSeed, randomSeed, SEED_RULE } from '#lib/data/world.ts';
	import type { MapRenderer } from '#lib/render/MapRenderer.ts';
	import { phone, type Shown } from './shown.svelte.ts';

	/** What isn't about one place: sharing, saved places, other worlds, how to get about. */
	let {
		shown,
		seed,
		world,
		renderer,
		saved,
		visit,
		drop
	}: {
		shown: Shown;
		seed: string;
		world: WorldDocument;
		renderer: MapRenderer;
		saved: Saved[];
		visit: (saved: Saved) => void;
		/** Forgets a saved place. */
		drop: (saved: Saved) => void;
	} = $props();

	let said = $state('');
	let asked = $state('');
	const wrong = $derived(asked.trim() !== '' && parseSeed(asked.trim()) === null);
	/** Shares it the way the device does, or else as told. */
	async function share(what: ShareData, otherwise: () => unknown, done: string) {
		if (phone.current && navigator.canShare?.(what))
			return void navigator.share(what).catch(() => {});
		await otherwise();
		said = done;
	}
	const link = () =>
		share(
			{ title: document.title, url: location.href },
			() => navigator.clipboard.writeText(location.href),
			'The link is copied. It opens at this place and year.'
		);
	async function picture() {
		const file = new File([await renderer.picture()], `chronicler-${seed}.jpg`, {
			type: 'image/jpeg'
		});
		await share(
			{ files: [file] },
			() => {
				const a = document.createElement('a');
				[a.href, a.download] = [URL.createObjectURL(file), file.name];
				a.click();
				setTimeout(() => URL.revokeObjectURL(a.href), 1000);
			},
			'The picture is in your downloads.'
		);
	}
	function forge(e: SubmitEvent) {
		e.preventDefault();
		const to = asked.trim() ? parseSeed(asked.trim()) : String(randomSeed());
		if (to !== null) void goto(resolve('/w/[seed]', { seed: encodeURIComponent(to) }));
	}
	const KEYS = [
		['Space', 'play or stop'],
		[', and .', 'the great event before, or the next'],
		['/', 'search'],
		['Arrows, + and −', 'move and zoom'],
		['Q, E, R, F', 'turn and tilt'],
		['0', 'the whole map'],
		['Escape', 'back']
	];
</script>

<div class="page">
	<h2><a href={resolve('/')}>Chronicler</a></h2>
	<p>World {seed} · {world.map.archetype.replaceAll('-', ' ')}</p>
	<div class="choices">
		<button type="button" onclick={link}>Share this view</button>
		<button type="button" onclick={picture}>Save a picture</button>
		<button
			type="button"
			onclick={() => {
				shown.close();
				shown.bare = true;
			}}
		>
			Only the map
		</button>
	</div>
	{#if said}<p role="status">{said}</p>{/if}

	<h3>Saved places</h3>
	{#each saved as place (place)}
		<div class="saved">
			<button type="button" onclick={() => visit(place)}>
				<strong>{place.name}</strong>
				{#if place.seed !== seed}<small>World {place.seed}</small>{/if}
			</button>
			<button type="button" onclick={() => drop(place)} aria-label="Forget {place.name}">×</button>
		</div>
	{:else}
		<p>Tap a place, then the star, to keep it here.</p>
	{/each}

	<h3>Another world</h3>
	<form class="choices" onsubmit={forge}>
		<input bind:value={asked} placeholder="Number or word" aria-label="Seed" autocomplete="off" />
		<button type="submit">{asked.trim() ? 'Go there' : 'A new one'}</button>
	</form>
	{#if wrong}<p>{SEED_RULE}</p>{/if}

	<h3>Getting about</h3>
	{#if phone.current}
		<ul>
			<li>Drag to move, pinch to zoom, tap twice to come closer.</li>
			<li>Slide two fingers up to look across the land, twist them to turn.</li>
			<li>Tap any place to ask about it.</li>
			<li>Tap the year to type another.</li>
		</ul>
	{:else}
		<p>
			Drag to move, scroll to zoom, drag with the right button to turn and tilt. Click any place to
			ask about it, or the year to type another.
		</p>
		<dl>
			{#each KEYS as [key, what] (key)}<dt>{key}</dt>
				<dd>{what}</dd>{/each}
		</dl>
	{/if}
	<p class="small">
		Engine {world.engineVersion} · {world.mesh.cellCount.toLocaleString('en-US')} cells
	</p>
</div>

<style>
	h2 a {
		color: inherit;
		text-decoration: none;
	}
	.saved {
		display: flex;
		border-bottom: 1px solid rgb(59 47 36 / 0.15);
	}
	.saved button {
		min-height: 2.75rem;
		padding: 0.3rem 0;
		font: inherit;
		text-align: left;
		color: inherit;
		background: none;
		border: 0;
		cursor: pointer;
	}
	.saved button:first-child {
		flex: 1;
	}
	.saved button:last-child {
		width: 2.75rem;
		text-align: center;
		font-size: 1.3rem;
	}
	.saved small {
		display: block;
		color: var(--ink-faded);
	}
	form input {
		flex: 1;
		min-width: 0;
		height: 2.5rem;
		padding: 0 0.7rem;
		font: inherit;
		font-size: 1rem;
		color: inherit;
		background: rgb(255 250 235 / 0.7);
		border: 1px solid var(--ink-faded);
		border-radius: 1.25rem;
	}
	ul {
		margin: 0;
		padding-left: 1.1rem;
	}
	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.15rem 0.9rem;
		margin: 0.4rem 0;
	}
	dt {
		font-weight: 600;
	}
	dd {
		margin: 0;
	}
	.small {
		margin-top: 1rem;
		font-size: 0.85rem;
	}
</style>
