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
