import { expect, test } from '@playwright/test';

test('a first visit shows the bookmark wall and selection follows the pointer', async ({ page }) => {
  await page.goto('/');
  const tiles = page.locator('.welcome-tile');
  await expect(tiles).toHaveCount(66);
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
  await expect(page.locator('.welcome-tile')).toHaveCount(66);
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

test('scrolling rolls the wall and the highlight stays in place', async ({ page }) => {
  await page.goto('/');
  const selected = page.locator('.welcome-tile.selected');
  const start = (await selected.boundingBox())!;
  await page.mouse.move(100, 60); // over the text column, not the wall
  // Far enough to pass the point where the wall jumps back unseen.
  await page.mouse.wheel(0, 2000);
  const roll = () => page.locator('.welcome-wall-grid').evaluate((grid) => (grid as HTMLElement).style.getPropertyValue('--wall-roll'));
  await expect.poll(roll).not.toBe('');
  let last = '';
  await expect.poll(async () => { const now = await roll(); const still = now === last; last = now; return still; }).toBe(true);
  await expect(selected).toHaveCount(1);
  const end = (await selected.boundingBox())!;
  expect(Math.abs(end.y - start.y)).toBeLessThan(start.height * 0.6);
  expect(Math.abs(end.x - start.x)).toBeLessThan(start.width * 0.6);
});

test('the wall stays still with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.welcome-tile')).toHaveCount(66);
  await page.mouse.move(100, 60);
  await page.mouse.wheel(0, 500);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(page.locator('.welcome-wall-grid')).not.toHaveAttribute('style', /--wall-roll/);
});
