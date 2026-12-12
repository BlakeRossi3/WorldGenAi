<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
</script>

<main>
	<h1>{page.status}</h1>
	<p>{page.error?.message}</p>
	<a href={resolve('/')}>Return to the map room</a>
</main>

<style>
	main {
		min-height: 100dvh;
		display: grid;
		place-content: center;
		text-align: center;
		gap: 0.5rem;
	}
	h1 {
		font-family: var(--font-display);
		margin: 0;
	}
	a {
		color: var(--accent);
	}
</style>
