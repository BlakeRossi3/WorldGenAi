import { expect as quick, test } from '@playwright/test';

const expect = quick.configure({ timeout: 60_000 }); // the map is drawn without a graphics card

// The map itself needs the engine, which CI's gallery job runs.
test.beforeEach(async ({ request }) => {
	test.skip(!(await request.get('/api/health')).ok(), 'no engine on :5080');
	test.setTimeout(480_000);
});

test('the phone’s back gesture closes what is open before it leaves the world', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	await page.getByRole('textbox').fill('42');
	await page.getByRole('button', { name: 'Forge a World' }).click();
	const button = (name: string) => page.getByRole('button', { name, exact: true });
	const back = () => page.evaluate(() => history.back());

	await button('Cities').click();
	await page
		.getByRole('button', { name: /capital of/ })
		.first()
		.click();
	await expect(page.getByRole('region', { name: 'This place' })).toBeVisible();
	await back();
	await expect(page.getByRole('region', { name: 'Atlas' })).toBeVisible();

	await button('Stories').click();
	await page.locator('.list .row').first().click();
	await expect(button('Close')).toBeVisible();
	await back();
	await expect(button('Close')).toBeHidden();
	await expect(button('Menu')).toBeVisible();

	// What is closed by its button leaves nothing behind to go back through.
	await button('Menu').click();
	await button('Close').click();
	await expect(page.getByRole('region', { name: 'Menu' })).toBeHidden();
	await expect.poll(() => page.evaluate(() => JSON.stringify(history.state))).not.toContain('deep');
	await back();
	await expect(button('Forge a World')).toBeVisible();
});

test('a wide screen begins with the stories, and keeps them', async ({ page }) => {
	await page.goto('/w/42');
	await expect(page.getByRole('region', { name: 'Atlas' })).toBeVisible({ timeout: 120_000 });
	await expect.poll(() => page.evaluate(() => history.length)).toBeGreaterThan(2);
	await expect(page.getByRole('region', { name: 'Atlas' })).toBeVisible();
});
