import { test, expect, type Page } from './fixtures/browser';

const storedTitles = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('speedDialData')!)
  .flatMap((c: { bookmarks: { title: string }[] }) => c.bookmarks.map((b) => b.title)));

async function addBookmark(page: Page, title: string): Promise<void> {
  await page.evaluate(async (name) => {
    const store = await import('/src/data/store.ts');
    await store.createBookmark('c1', name, `https://${name.toLowerCase()}.example/`, null);
  }, title);
}

// #54: two tabs in local mode each kept their own copy and saved it whole,
// so a change made in one tab was lost when the other tab saved.
test('changes made in another tab survive this tab\'s next save', async ({ context }) => {
  await context.addInitScript(() => {
    if (localStorage.getItem('appMode')) return;
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([{ id: 'c1', name: 'Reading', order: 1, bookmarks: [] }]));
  });
  const first = await context.newPage();
  await first.goto('/');
  await first.waitForSelector('.category');
  const second = await context.newPage();
  await second.goto('/');
  await second.waitForSelector('.category');

  await addBookmark(first, 'Alpha');
  // The second tab shows it without a reload.
  await expect(second.getByAltText('Alpha')).toBeVisible();

  await addBookmark(second, 'Beta');
  await expect.poll(() => storedTitles(first)).toEqual(['Alpha', 'Beta']);
  await expect(first.getByAltText('Beta')).toBeVisible();

  await first.reload();
  await first.waitForSelector('.category');
  expect(await storedTitles(first)).toEqual(['Alpha', 'Beta']);
});

test('undoing an older reorder keeps a bookmark another tab added since', async ({ context }) => {
  await context.addInitScript(() => {
    if (localStorage.getItem('appMode')) return;
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([{ id: 'c1', name: 'Reading', order: 1, bookmarks: [
      { id: 'b1', title: 'One', url: 'https://one.example/', iconPath: null },
      { id: 'b2', title: 'Two', url: 'https://two.example/', iconPath: null },
    ] }]));
  });
  const first = await context.newPage();
  await first.goto('/');
  await first.waitForSelector('.category');
  const second = await context.newPage();
  await second.goto('/');
  await second.waitForSelector('.category');

  // Tab A moves One after Two (the keyboard move uses the drag code path).
  await first.locator('.bookmark-card[data-bookmark-id="b1"]').focus();
  await first.keyboard.press('Alt+ArrowRight');
  await expect.poll(() => storedTitles(first)).toEqual(['Two', 'One']);
  // Tab B adds Three; Tab A then undoes its move.
  await expect(second.getByAltText('One')).toBeVisible();
  await addBookmark(second, 'Three');
  await expect(first.getByAltText('Three')).toBeVisible();
  await first.locator('body').click({ position: { x: 5, y: 5 } });
  await first.keyboard.press('Control+z');
  await expect.poll(() => storedTitles(first)).toEqual(['One', 'Two', 'Three']);
});

test('a bookmark is never lost by moving it to a category deleted in another tab', async ({ context }) => {
  await context.addInitScript(() => {
    if (localStorage.getItem('appMode')) return;
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([
      { id: 'c1', name: 'Reading', order: 1, bookmarks: [{ id: 'b1', title: 'One', url: 'https://one.example/', iconPath: null }] },
      { id: 'c2', name: 'Gone', order: 2, bookmarks: [] },
    ]));
  });
  const first = await context.newPage();
  await first.goto('/');
  await first.waitForSelector('.category');
  const second = await context.newPage();
  await second.goto('/');
  await second.waitForSelector('.category');

  const moved = first.evaluate(async () => {
    const store = await import('/src/data/store.ts');
    // Wait until the other tab's deletion has arrived, then save the move.
    await new Promise<void>((resolve) => {
      const check = () => (store.getCategories().some((c) => c.id === 'c2') ? setTimeout(check, 50) : resolve());
      check();
    });
    try {
      await store.updateBookmark('b1', 'One', 'https://one.example/', null, 'c2');
      return 'saved';
    } catch (err) {
      return (err as Error).message;
    }
  });
  await second.evaluate(async () => {
    const store = await import('/src/data/store.ts');
    await store.deleteCategory('c2');
  });
  expect(await moved).toMatch(/no longer exists/);
  expect(await storedTitles(first)).toEqual(['One']);
});
