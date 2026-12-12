import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// Static output; unknown routes such as /w/42 fall back to the client-side app.
			adapter: adapter({ fallback: '404.html' })
		})
	],
	// The engine API (dotnet run --project engine/src/Chronicler.Api) listens on :5080.
	server: { proxy: { '/api': 'http://localhost:5080' } },
	preview: { proxy: { '/api': 'http://localhost:5080' } },
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
