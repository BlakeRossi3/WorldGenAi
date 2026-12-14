import { expect, test } from '@playwright/test';

test('forging a world shows the spinner until the engine answers', async ({ page }) => {
	let answer = () => {};
	await page.route('**/api/**', (route) => {
		answer = () => void route.abort();
	});
	await page.goto('/');
	await page.getByRole('textbox').fill('The Grey Marches');
	await page.getByRole('button', { name: 'Forge a World' }).click();
	await expect(page).toHaveURL(/\/w\/The%20Grey%20Marches$/);
	await expect(page.getByRole('status')).toContainText('Charting world The Grey Marches');
	answer();
	await expect(page.getByRole('alert')).toContainText('not answering');
});

test('an engine that is down gets a friendly error and a retry', async ({ page }) => {
	await page.route('**/api/**', (route) => route.fulfill({ status: 502 }));
	await page.goto('/w/7');
	await expect(page.getByRole('alert')).toContainText('The engine is not answering');
	await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Chronicler' })).toBeVisible();
});

test('a bad seed is a 404 that explains seeds', async ({ page }) => {
	await page.goto('/w/not%20a%20seed!');
	await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
	await expect(page.getByText('or a word')).toBeVisible();
});

test('the header fits on a phone', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.route('**/api/**', (route) => route.fulfill({ status: 502 }));
	await page.goto('/w/4294967295');
	const header = await page.locator('header').boundingBox();
	expect(header && header.x + header.width).toBeLessThanOrEqual(360);
	expect(header?.height).toBeLessThan(48);
});
