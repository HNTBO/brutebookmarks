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

test('after another tab saves, an older undo step no longer replays', async ({ context }) => {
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
  // Tab B adds Three. Tab A's history described its older library, so it
  // was cleared when Three arrived: Ctrl+Z changes nothing.
  await expect(second.getByAltText('One')).toBeVisible();
  await addBookmark(second, 'Three');
  await expect(first.getByAltText('Three')).toBeVisible();
  await first.locator('body').click({ position: { x: 5, y: 5 } });
  await first.keyboard.press('Control+z');
  await first.waitForTimeout(200);
  expect(await storedTitles(first)).toEqual(['Two', 'One', 'Three']);
});

test('undoing a category created before another tab filled it does not delete its bookmarks', async ({ context }) => {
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

  const created = await first.evaluate(async () => (await import('/src/data/store.ts')).createCategory('Fresh'));
  await expect(second.locator('.category-title', { hasText: 'Fresh' })).toBeVisible();
  await second.evaluate(async (id) => {
    const store = await import('/src/data/store.ts');
    await store.createBookmark(id, 'Kept', 'https://kept.example/', null);
  }, created);
  await expect(first.getByAltText('Kept')).toBeVisible();

  await first.locator('body').click({ position: { x: 5, y: 5 } });
  await first.keyboard.press('Control+z');
  await first.waitForTimeout(200);
  expect(await storedTitles(first)).toEqual(['Kept']);
  await expect(first.locator('.category-title', { hasText: 'Fresh' })).toBeVisible();
});

test('the bookmark form keeps its text when another tab deleted the chosen category', async ({ context }) => {
  await context.addInitScript(() => {
    if (localStorage.getItem('appMode')) return;
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([
      { id: 'c1', name: 'Reading', order: 1, bookmarks: [] },
      { id: 'c2', name: 'Gone', order: 2, bookmarks: [] },
    ]));
  });
  const first = await context.newPage();
  await first.goto('/');
  await first.waitForSelector('.category');
  const second = await context.newPage();
  await second.goto('/');
  await second.waitForSelector('.category');

  await first.locator('.category[data-category-id="c2"] .add-bookmark').click();
  await expect(first.locator('#bookmark-modal')).toHaveClass(/active/);
  await first.fill('#bookmark-title', 'Keep me');
  await first.fill('#bookmark-url', 'https://keep.example/');

  await second.evaluate(async () => (await import('/src/data/store.ts')).deleteCategory('c2'));
  await expect(first.locator('.category[data-category-id="c2"]')).toHaveCount(0);

  await first.getByRole('button', { name: 'Save Bookmark' }).click();
  await expect(first.locator('#confirm-modal-message')).toHaveText('That category no longer exists. Pick another one.');
  await first.click('#confirm-modal-ok');
  // The form is still open with its text, and only existing categories are offered.
  await expect(first.locator('#bookmark-modal')).toHaveClass(/active/);
  await expect(first.locator('#bookmark-title')).toHaveValue('Keep me');
  await expect(first.locator('#bookmark-category-select option')).toHaveText(['Reading']);
  expect(await storedTitles(first)).toEqual([]);

  await first.getByRole('button', { name: 'Save Bookmark' }).click();
  await expect.poll(() => storedTitles(first)).toEqual(['Keep me']);
});

test('clearing storage in another tab empties this tab instead of being written back', async ({ context }) => {
  await context.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (localStorage.getItem('appMode')) return;
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([{ id: 'c1', name: 'Reading', order: 1, bookmarks: [
      { id: 'b1', title: 'One', url: 'https://one.example/', iconPath: null },
    ] }]));
  });
  const first = await context.newPage();
  await first.goto('/');
  await first.waitForSelector('.category');
  const second = await context.newPage();
  await second.goto('/');
  await second.waitForSelector('.category');

  await second.evaluate(() => localStorage.clear());
  await expect(first.locator('.category')).toHaveCount(0);
  await first.waitForTimeout(300);
  expect(await first.evaluate(() => localStorage.getItem('speedDialData'))).toBeNull();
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

test('saving an edit for a bookmark another tab deleted keeps the form and explains', async ({ context }) => {
  await context.addInitScript(() => {
    if (localStorage.getItem('appMode')) return;
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([{ id: 'c1', name: 'Reading', order: 1, bookmarks: [
      { id: 'b1', title: 'One', url: 'https://one.example/', iconPath: null },
    ] }]));
  });
  const first = await context.newPage();
  await first.goto('/');
  await first.waitForSelector('.category');
  const second = await context.newPage();
  await second.goto('/');
  await second.waitForSelector('.category');

  await first.evaluate(async () => (await import('/src/components/modals/bookmark-modal.ts')).openEditBookmarkModal('c1', 'b1'));
  await expect(first.locator('#bookmark-modal')).toHaveClass(/active/);
  await first.fill('#bookmark-title', 'Edited title');

  await second.evaluate(async () => (await import('/src/data/store.ts')).deleteBookmarkById('b1'));
  await expect(first.getByAltText('One')).toHaveCount(0);

  await first.getByRole('button', { name: 'Save Bookmark' }).click();
  await expect(first.locator('#confirm-modal-message')).toContainText('This bookmark was deleted in another tab');
  await first.click('#confirm-modal-ok');
  await expect(first.locator('#bookmark-modal')).toHaveClass(/active/);
  await expect(first.locator('#bookmark-title')).toHaveValue('Edited title');
  expect(await storedTitles(first)).toEqual([]);
});
