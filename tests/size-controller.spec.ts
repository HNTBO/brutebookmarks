import { test, expect } from './fixtures/browser';

test('dragging the size controller previews sizes and saves them once on release', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([{ id: 'c1', name: 'Reading', order: 1, bookmarks: [
      { id: 'b1', title: 'One', url: 'https://one.example/', iconPath: null },
    ] }]));
    localStorage.setItem('cardSize', '70');
    localStorage.setItem('pageWidth', '60');
    const counts: Record<string, number> = {};
    (window as unknown as { sizeWrites: Record<string, number> }).sizeWrites = counts;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'cardSize' || key === 'pageWidth') counts[key] = (counts[key] ?? 0) + 1;
      return setItem.call(this, key, value);
    };
  });
  await page.goto('/');
  await page.waitForSelector('.category');

  const handle = page.locator('#size-handle');
  const grid = page.locator('.bookmarks-grid').first();
  const box = await handle.boundingBox();
  if (!box) throw new Error('The size handle must be visible');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const writes = () => page.evaluate(() => ({ ...(window as unknown as { sizeWrites: Record<string, number> }).sizeWrites }));
  const before = await writes();

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y + 25, { steps: 20 });
  // While dragging, the cards already show the new size but nothing is saved.
  await expect.poll(() => grid.evaluate((el) => (el as HTMLElement).style.gridTemplateColumns)).not.toContain('minmax(70px');
  expect(await writes()).toEqual(before);
  expect(await page.evaluate(() => localStorage.getItem('cardSize'))).toBe('70');

  await page.mouse.up();
  const size = Number(await handle.getAttribute('aria-valuenow'));
  expect(size).toBeGreaterThan(70);
  expect(await page.evaluate(() => localStorage.getItem('cardSize'))).toBe(String(size));
  const after = await writes();
  expect((after.cardSize ?? 0) - (before.cardSize ?? 0)).toBe(1);
  expect((after.pageWidth ?? 0) - (before.pageWidth ?? 0)).toBe(1);

  // One undo step puts the original size back.
  await page.locator('body').click({ position: { x: 5, y: 400 } });
  await page.keyboard.press('Control+z');
  await expect(handle).toHaveAttribute('aria-valuenow', '70');
  expect(await page.evaluate(() => localStorage.getItem('cardSize'))).toBe('70');
});

test('a failing preference write never leaves the size drag active', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([{ id: 'c1', name: 'Reading', order: 1, bookmarks: [] }]));
    localStorage.setItem('cardSize', '70');
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'cardSize' && (window as unknown as { failSizeWrites?: boolean }).failSizeWrites) {
        throw new DOMException('Full', 'QuotaExceededError');
      }
      return setItem.call(this, key, value);
    };
  });
  await page.goto('/');
  await page.waitForSelector('.category');
  await page.evaluate(() => { (window as unknown as { failSizeWrites: boolean }).failSizeWrites = true; });
  page.on('pageerror', () => {});

  const handle = page.locator('#size-handle');
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 25, { steps: 10 });
  await page.mouse.up();
  await expect(handle).not.toHaveClass(/dragging/);

  // Moving after release no longer changes the size.
  const size = await handle.getAttribute('aria-valuenow');
  await page.mouse.move(x, y + 60, { steps: 10 });
  await page.waitForTimeout(100);
  expect(await handle.getAttribute('aria-valuenow')).toBe(size);
});
