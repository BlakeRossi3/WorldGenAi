<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
</script>

<main>
	<h1>{page.status}</h1>
	<p>{page.error?.message}</p>
	<a href={resolve('/')}>Back to the start</a>
</main>

<style>
	main {
		min-height: 100dvh;
		display: grid;
		place-content: center;
		text-align: center;
		gap: 0.5rem;
		padding: 1rem;
		text-wrap: balance;
	}
	h1 {
		font-family: var(--font-display);
		margin: 0;
	}
	a {
		padding: 0.7rem;
		color: var(--accent);
	}
</style>
