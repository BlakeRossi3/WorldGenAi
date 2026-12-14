import { defineConfig, devices } from '@playwright/test';

// Smoke tests of the built site (run `npm run build` first; --bypass-lock lets a preview you have open keep running). The engine API is stubbed per test, so none is needed.
export default defineConfig({
	testDir: 'e2e',
	use: { baseURL: 'http://localhost:4174', trace: 'off' },
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: { command: 'npm run preview -- --port 4174 --strictPort --bypass-lock', port: 4174 }
});
