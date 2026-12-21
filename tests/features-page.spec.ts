import { expect, test } from '@playwright/test';

test('the features page shows the demo, its icons and working tabs', async ({ page }) => {
  await page.goto('/features.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bookmarks you can see');
  await expect(page.locator('video')).toHaveAttribute('src', '/media/brutebookmarks-demo.mp4');
  await expect.poll(() => page.locator('.card img:visible').evaluateAll(
    (images) => images.length > 0 && images.every((image) => (image as HTMLImageElement).naturalWidth === 256),
  )).toBe(true);

  await expect(page.locator('.video-links')).toBeVisible();
  await page.locator('label[for="tab-music"]').click();
  await expect(page.locator('.music')).toBeVisible();
  await expect(page.locator('.video-links')).toBeHidden();
});

test('the features page follows the saved theme and fits a phone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/features.html');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(253, 246, 227)');
  await expect(page.locator('.band.video .open')).toHaveCSS('color', 'rgb(0, 43, 54)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
