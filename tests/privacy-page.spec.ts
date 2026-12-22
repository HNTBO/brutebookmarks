import { expect, test } from '@playwright/test';

for (const theme of ['dark', 'light']) {
  test(`the privacy page follows the saved ${theme} theme and fits a phone`, async ({ page }) => {
    await page.addInitScript((saved) => localStorage.setItem('theme', saved), theme);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/privacy.html');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy policy');
    await expect(page.locator('body')).toHaveCSS(
      'background-color',
      theme === 'light' ? 'rgb(253, 246, 227)' : 'rgb(0, 12, 23)',
    );
    await expect(page.getByRole('link', { name: 'contact@brutebookmarks.com' }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
}
