import { test, expect, type Page } from './fixtures/browser';

const LIBRARY = JSON.stringify([
  {
    id: 'c1', name: 'Reading', order: 1,
    bookmarks: [
      { id: 'b1', title: 'First', url: 'https://first.example/', iconPath: null, order: 1 },
      { id: 'b2', title: 'Second', url: 'https://second.example/', iconPath: null, order: 2 },
    ],
  },
]);

async function localMode(page: Page): Promise<void> {
  await page.addInitScript((library: string) => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', library);
  }, LIBRARY);
  await page.goto('/');
  await page.waitForSelector('.category');
}

const activeId = (page: Page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName);
const focusInside = (page: Page, selector: string) => page.evaluate((sel) => !!document.querySelector(sel)?.contains(document.activeElement), selector);

test('settings takes focus on open, keeps Tab inside, and returns focus on Escape', async ({ page }) => {
  await localMode(page);
  await page.focus('#settings-btn');
  await page.keyboard.press('Enter');
  await expect(page.locator('#settings-modal')).toHaveClass(/active/);
  await expect.poll(() => focusInside(page, '#settings-modal')).toBe(true);

  // Tab many times forward and back: focus never reaches the page behind.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    expect(await focusInside(page, '#settings-modal')).toBe(true);
  }
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await focusInside(page, '#settings-modal')).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(page.locator('#settings-modal')).not.toHaveClass(/active/);
  await expect.poll(() => activeId(page)).toBe('settings-btn');
});

test('the bookmark form starts on its first field and returns focus to the card button after a re-render', async ({ page }) => {
  await localMode(page);
  const edit = page.locator('.edit-btn[data-bookmark-id="b2"]');
  await edit.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bookmark-modal')).toHaveClass(/active/);
  await expect.poll(() => activeId(page)).toBe('bookmark-title');

  // Save: the library re-renders (every card is replaced) and the modal closes.
  await page.fill('#bookmark-title', 'Second renamed');
  await page.keyboard.press('Enter');
  await expect(page.locator('#bookmark-modal')).not.toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el?.classList.contains('edit-btn') ? el.dataset.bookmarkId : el?.tagName;
  })).toBe('b2');
});

test('a data update keeps keyboard focus on the same control', async ({ page }) => {
  await localMode(page);
  await page.locator('.edit-btn[data-bookmark-id="b1"]').focus();
  await page.evaluate(async () => {
    const { renderCategories } = await import('/src/components/categories.ts');
    renderCategories();
  });
  expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.bookmarkId)).toBe('b1');
});

test('a confirmation over another dialog returns focus into that dialog', async ({ page }) => {
  await localMode(page);
  await page.locator('.edit-btn[data-bookmark-id="b1"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bookmark-modal')).toHaveClass(/active/);
  await page.focus('#bookmark-url');
  await page.evaluate(async () => {
    const { styledAlert } = await import('/src/components/modals/confirm-modal.ts');
    void styledAlert('Fixture alert');
  });
  await expect(page.locator('#confirm-modal')).toHaveClass(/active/);
  await expect.poll(() => activeId(page)).toBe('confirm-modal-ok');
  await page.keyboard.press('Enter');
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/active/);
  await expect.poll(() => activeId(page)).toBe('bookmark-url');
});

test('the welcome gate is a labelled dialog that takes focus and keeps Tab inside', async ({ page }) => {
  await page.goto('/');
  const gate = page.getByRole('dialog', { name: 'Welcome to Brute Bookmarks' });
  await expect(gate).toBeVisible();
  await expect.poll(() => activeId(page)).toBe('gate-local-btn');
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await focusInside(page, '#welcome-gate')).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(gate).toBeVisible();
});

test('focus stays on a card whose URL or position changed in the update', async ({ page }) => {
  await localMode(page);
  await page.locator('.bookmark-card[data-bookmark-id="b2"]').focus();
  await page.evaluate(async () => {
    const store = await import('/src/data/store.ts');
    // Change the focused card's URL, then add a card before it.
    await store.updateBookmark('b2', 'Second', 'https://second.example/moved', null);
    const [category] = store.getCategories();
    category.bookmarks.unshift({ id: 'b0', title: 'Zeroth', url: 'https://zeroth.example/', iconPath: null });
    store.rerender();
  });
  expect(await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el?.classList.contains('bookmark-card') ? el.dataset.bookmarkId : el?.tagName;
  })).toBe('b2');
});
