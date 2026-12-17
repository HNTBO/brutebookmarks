import { test, expect, type Page } from './fixtures/browser';

const LIBRARY = JSON.stringify([
  {
    id: 'c1', name: 'Reading', order: 1,
    bookmarks: [
      { id: 'b1', title: 'First', url: 'https://first.example/', iconPath: null, order: 1 },
      { id: 'b2', title: 'Second', url: 'https://second.example/', iconPath: null, order: 2 },
      { id: 'b3', title: 'Third', url: 'https://third.example/', iconPath: null, order: 3 },
    ],
  },
  { id: 'c2', name: 'Work', order: 2, bookmarks: [] },
]);

async function localMode(page: Page): Promise<void> {
  await page.addInitScript((library: string) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', library);
  }, LIBRARY);
  await page.goto('/');
  await page.waitForSelector('.category');
}

const storedOrder = (page: Page) => page.evaluate(() => {
  const data = JSON.parse(localStorage.getItem('speedDialData')!) as Array<{ name: string; order?: number; bookmarks: Array<{ title: string }> }>;
  const reading = data.find((c) => c.name === 'Reading')!;
  const byOrder = [...data].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return { categories: byOrder.map((c) => c.name), first: reading.bookmarks.map((b) => b.title) };
});

const focusedBookmarkId = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.bookmarkId ?? null);

test('the "+ Add" card is reachable with Tab and opens the form with Enter', async ({ page }) => {
  await localMode(page);
  const addCard = page.getByRole('button', { name: 'Add bookmark to Reading' });
  await page.locator('.bookmark-card[data-bookmark-id="b3"]').focus();
  // Tab from the last card (past its edit button) lands on the add card.
  for (let i = 0; i < 4 && !(await addCard.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(addCard).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bookmark-modal')).toHaveClass(/active/);
});

test('Alt+Arrow moves a bookmark, keeps focus on it, and undo puts it back', async ({ page }) => {
  await localMode(page);
  await page.locator('.bookmark-card[data-bookmark-id="b1"]').focus();
  await page.keyboard.press('Alt+ArrowRight');
  await expect.poll(async () => (await storedOrder(page)).first).toEqual(['Second', 'First', 'Third']);
  expect(await focusedBookmarkId(page)).toBe('b1');
  await page.keyboard.press('Alt+ArrowDown');
  await expect.poll(async () => (await storedOrder(page)).first).toEqual(['Second', 'Third', 'First']);
  // Already last: nothing changes.
  await page.keyboard.press('Alt+ArrowRight');
  expect((await storedOrder(page)).first).toEqual(['Second', 'Third', 'First']);
  await page.keyboard.press('Alt+ArrowLeft');
  await expect.poll(async () => (await storedOrder(page)).first).toEqual(['Second', 'First', 'Third']);

  await page.locator('body').focus();
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await storedOrder(page)).first).toEqual(['Second', 'Third', 'First']);
});

test('a category drag handle is a keyboard control that moves the category', async ({ page }) => {
  await localMode(page);
  const handle = page.getByRole('button', { name: /^Move Reading/ });
  await handle.focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await storedOrder(page)).categories).toEqual(['Work', 'Reading']);
  await expect(page.getByRole('button', { name: /^Move Reading/ })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await storedOrder(page)).categories).toEqual(['Reading', 'Work']);
});

test('the size controller is a slider operated with the arrow keys', async ({ page }) => {
  await localMode(page);
  const slider = page.getByRole('slider', { name: 'Card size and page width' });
  await slider.focus();
  const before = await page.evaluate(() => [localStorage.getItem('cardSize'), localStorage.getItem('pageWidth')]);
  const cardSize = Number(await slider.getAttribute('aria-valuenow'));
  await page.keyboard.press('ArrowDown');
  await expect(slider).toHaveAttribute('aria-valuenow', String(Math.min(120, cardSize + 5)));
  await page.keyboard.press('ArrowLeft');
  await expect(slider).toHaveAttribute('aria-valuetext', /page width \d+%/);
  const after = await page.evaluate(() => [localStorage.getItem('cardSize'), localStorage.getItem('pageWidth')]);
  expect(after).not.toEqual(before);
});

test('emoji results can be picked with the keyboard', async ({ page }) => {
  await page.route('https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/**', (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"><circle cx="18" cy="18" r="16" fill="gold"/></svg>',
  }));
  await localMode(page);
  await page.locator('.edit-btn[data-bookmark-id="b1"]').focus();
  await page.keyboard.press('Enter');
  await page.click('#use-emoji-btn');
  await page.fill('#emoji-search-query', 'star');
  const first = page.locator('#emoji-results .icon-result').first();
  await expect(first).toHaveAttribute('role', 'button');
  await first.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bookmark-icon-path')).toHaveValue(/twemoji/);
});

test('arrow keys used by the slider or a handle do not also switch the visible tab', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([
      { id: 'g-a', name: 'Alpha', order: 1, groupId: 'g1', bookmarks: [{ id: 'ba', title: 'A', url: 'https://a.example/', iconPath: null }] },
      { id: 'g-b', name: 'Beta', order: 2, groupId: 'g1', bookmarks: [{ id: 'bb', title: 'B', url: 'https://b.example/', iconPath: null }] },
      { id: 'solo', name: 'Solo', order: 2, bookmarks: [] },
    ]));
    localStorage.setItem('speedDialTabGroups', JSON.stringify([{ id: 'g1', name: 'Group', order: 1 }]));
  });
  await page.goto('/');
  await page.waitForSelector('.tab-group');
  const activeTab = () => page.evaluate(() => (document.querySelector('.tab-active') as HTMLElement | null)?.dataset.tabCategoryId);
  const before = await activeTab();

  await page.getByRole('slider', { name: 'Card size and page width' }).focus();
  // Check after each press: two switches would otherwise cancel out.
  await page.keyboard.press('ArrowRight');
  expect(await activeTab()).toBe(before);
  await page.keyboard.press('ArrowLeft');
  expect(await activeTab()).toBe(before);

  const handle = page.getByRole('button', { name: /^Move Solo/ });
  await handle.focus();
  await page.keyboard.press('ArrowRight');
  expect(await activeTab()).toBe(before);
});

test('a reorder handle becomes visible when it has keyboard focus', async ({ page }) => {
  await localMode(page);
  const handle = page.getByRole('button', { name: /^Move Reading/ });
  await page.locator('#add-category-btn').focus();
  // Reach the handle with the keyboard so :focus-visible applies.
  for (let i = 0; i < 6 && !(await handle.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(handle).toBeFocused();
  await expect.poll(() => handle.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});
