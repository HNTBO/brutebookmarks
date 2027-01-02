import { test, expect, type Page } from './fixtures/browser';

const LIBRARY = JSON.stringify([
  { id: 'c1', name: 'Reading', order: 1, bookmarks: [{ id: 'b1', title: 'First', url: 'https://first.example/', iconPath: null, order: 1 }] },
]);

async function localMode(page: Page): Promise<void> {
  await page.addInitScript((library: string) => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', library);
  }, LIBRARY);
  await page.goto('/');
  await page.waitForSelector('.category');
}

async function openEdit(page: Page): Promise<void> {
  await page.locator('.edit-btn[data-bookmark-id="b1"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bookmark-modal')).toHaveClass(/active/);
}

test('Enter in the Wikimedia search searches instead of saving and closing the form (#56)', async ({ page }) => {
  let searched = 0;
  await page.route('https://commons.wikimedia.org/**', (route) => {
    searched++;
    return route.fulfill({ contentType: 'application/json', body: '{"query":{"pages":{}}}' });
  });
  await localMode(page);
  await openEdit(page);
  await page.click('#search-wikimedia-btn');
  await page.fill('#icon-search-query', 'github');
  await page.press('#icon-search-query', 'Enter');
  await expect.poll(() => searched).toBeGreaterThan(0);
  await expect(page.locator('#bookmark-modal')).toHaveClass(/active/);
});

test('Enter in the emoji search keeps the form open (#56)', async ({ page }) => {
  await page.route('https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/**', (route) => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
  }));
  await localMode(page);
  await openEdit(page);
  await page.click('#use-emoji-btn');
  await page.fill('#emoji-search-query', 'star');
  await page.press('#emoji-search-query', 'Enter');
  await page.waitForTimeout(300);
  await expect(page.locator('#bookmark-modal')).toHaveClass(/active/);
  const titles = await page.evaluate(() => JSON.parse(localStorage.getItem('speedDialData')!)[0].bookmarks.map((b: { title: string }) => b.title));
  expect(titles).toEqual(['First']);
});

test('controls have names, the column picker reports its state, and cards are named once (#66)', async ({ page }) => {
  await localMode(page);
  await expect(page.getByRole('button', { name: /^Edit category Reading/ })).toHaveCount(1);
  // Holding Ctrl turns the button into "add a tab", and its name follows.
  await page.keyboard.down('Control');
  await expect(page.getByRole('button', { name: 'Add tab beside this category' })).toHaveCount(1);
  await page.keyboard.up('Control');
  await expect(page.getByRole('button', { name: /^Edit category Reading/ })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'First', exact: true })).toHaveCount(1);
  await expect(page.locator('#icon-search-query')).toHaveAttribute('aria-label', /Wikimedia/);
  await expect(page.locator('#emoji-search-query')).toHaveAttribute('aria-label', /emoji/i);
  await expect(page.locator('.bookmark-icon').first()).toHaveAttribute('loading', 'lazy');
  const pressed = await page.locator('.column-picker-btn').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-pressed')));
  expect(pressed.filter((value) => value === 'true')).toHaveLength(1);
});

test('reduced motion turns off animations and transitions (#66)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await localMode(page);
  const durations = await page.evaluate(() => {
    const card = document.querySelector('.bookmark-card') as HTMLElement;
    const style = getComputedStyle(card);
    return { transition: style.transitionDuration, scroll: getComputedStyle(document.documentElement).scrollBehavior };
  });
  expect(durations.transition.split(',').every((d) => parseFloat(d) <= 0.001)).toBe(true);
  expect(durations.scroll).toBe('auto');
});

test('the wireframe button follows the system theme in auto mode', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('theme', 'auto');
    localStorage.setItem('wireframe_dark', 'true');
    localStorage.setItem('wireframe_light', 'false');
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await localMode(page);
  for (const [width, active, plain] of [[1280, '#wireframe-btn', '#theme-toggle-btn'], [390, '#mobile-wireframe-btn', '#mobile-theme-btn']] as const) {
    await page.setViewportSize({ width, height: 800 });
    const look = (selector: string) => page.locator(selector).evaluate((button) => {
      const style = getComputedStyle(button);
      return [style.backgroundColor, style.color, style.outlineStyle].join(' ');
    });
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(async () => (await look(active)) === (await look(plain))).toBe(false);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(async () => (await look(active)) === (await look(plain))).toBe(true);
  }
});
