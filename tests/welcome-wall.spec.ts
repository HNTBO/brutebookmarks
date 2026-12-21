import { expect, test } from '@playwright/test';

test('a first visit shows the bookmark wall and selection follows the pointer', async ({ page }) => {
  await page.goto('/');
  const tiles = page.locator('.welcome-tile');
  await expect(tiles).toHaveCount(48);
  await expect(page.locator('.welcome-tile.selected')).toHaveCount(1);
  await expect.poll(() => page.locator('.welcome-tile img').evaluateAll(
    (images) => images.every((image) => (image as HTMLImageElement).naturalWidth === 256),
  )).toBe(true);

  await page.mouse.move(1000, 200);
  const first = await page.evaluate(() => [...document.querySelectorAll('.welcome-tile')].findIndex((tile) => tile.classList.contains('selected')));
  await page.mouse.move(1000, 500);
  await expect(page.locator('.welcome-tile.selected')).toHaveCount(1);
  await expect(tiles.nth(first)).not.toHaveClass(/selected/);
});

test('on phones the wall sits between the logo and the headline', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.welcome-tile')).toHaveCount(48);
  const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
  const [logo, wall, headline, button] = [
    await box('.welcome-gate-logo'), await box('#welcome-wall'), await box('#welcome-gate-subtitle'), await box('#gate-local-btn'),
  ];
  expect(logo.y + logo.height).toBeLessThanOrEqual(wall.y);
  expect(wall.y + wall.height).toBeLessThanOrEqual(headline.y);
  expect(Math.abs(logo.width - button.width)).toBeLessThan(1);
});

test('returning users never build the wall', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('appMode', 'local'));
  await page.goto('/');
  await expect(page.locator('#settings-btn')).toBeVisible();
  await expect(page.locator('.welcome-tile')).toHaveCount(0);
});
