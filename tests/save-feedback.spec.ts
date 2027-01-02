import { test, expect, type Page } from './fixtures/browser';

// Signed-in setup with a mock Clerk and Convex client whose mutations the
// test controls through window.__mutation.
async function syncMode(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('appMode', 'sync');
    const w = window as unknown as Record<string, unknown>;
    w.__calls = [] as unknown[];
    w.__mutation = async () => null;
    w.__BB_MOCK_CLERK__ = {
      user: { id: 'u1', hasImage: false, primaryEmailAddress: { emailAddress: 'fixture@test.local' } },
      session: { getToken: async () => null },
      load: async () => {},
      addListener: () => () => {},
      mountUserButton: (el: HTMLElement) => { el.innerHTML = '<button>U</button>'; },
      mountSignIn: () => {},
    };
    let index = 0;
    w.__BB_MOCK_CONVEX_CLIENT__ = {
      setAuth: () => {},
      query: async () => null,
      mutation: (_ref: unknown, args: unknown) => {
        (w.__calls as unknown[]).push(args);
        return (w.__mutation as (a: unknown) => Promise<unknown>)(args);
      },
      connectionState: () => ({ isWebSocketConnected: true }),
      action: async () => ({ iconUrl: null, source: 'not-found' }),
      onUpdate: (_ref: unknown, _args: unknown, callback: (value: unknown) => void) => {
        index += 1;
        const current = index;
        setTimeout(() => {
          if (current === 1) callback([{ _id: 'c1', name: 'Work', order: 1 }]);
          if (current === 2) callback([]);
          if (current === 3) callback([{ _id: 'b1', categoryId: 'c1', title: 'Existing', url: 'https://existing.example/', order: 1 }]);
          if (current === 5) callback(null);
        }, 20);
        return () => {};
      },
    };
  });
  await page.goto('/');
  await expect(page.getByAltText('Existing')).toBeVisible();
}

async function openAdd(page: Page): Promise<void> {
  await page.locator('[data-action="add-bookmark"]').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bookmark-modal')).toHaveClass(/active/);
  await page.fill('#bookmark-title', 'New one');
  await page.fill('#bookmark-url', 'https://new.example/');
}

test('a rejected save keeps the form open and says why (#53)', async ({ page }) => {
  await syncMode(page);
  await page.evaluate(() => {
    (window as unknown as { __mutation: () => Promise<unknown> }).__mutation = async () => { throw new Error('Uncaught Error: Invalid URL scheme: ftp:'); };
  });
  await openAdd(page);
  await page.locator('#bookmark-form button[type="submit"]').click();
  await expect(page.locator('#confirm-modal-message')).toContainText("Couldn't save the bookmark");
  await expect(page.locator('#confirm-modal-message')).toContainText('Invalid URL scheme');
  await page.locator('#confirm-modal-ok').click();
  await expect(page.locator('#bookmark-modal')).toHaveClass(/active/);
  await expect(page.locator('#bookmark-title')).toHaveValue('New one');
  await expect(page.locator('#bookmark-form button[type="submit"]')).toBeEnabled();
});

test('a second click while saving cannot queue a duplicate (#53)', async ({ page }) => {
  await syncMode(page);
  await page.evaluate(() => {
    const w = window as unknown as { __mutation: () => Promise<unknown>; __release: () => void };
    w.__mutation = () => new Promise((resolve) => { w.__release = () => resolve('new-id'); });
  });
  await openAdd(page);
  const save = page.locator('#bookmark-form button[type="submit"]');
  await save.click();
  await expect(save).toBeDisabled();
  await expect(save).toHaveText('Saving…');
  await page.locator('#bookmark-form').evaluate((form: HTMLFormElement) => form.requestSubmit());
  await page.evaluate(() => (window as unknown as { __release: () => void }).__release());
  await expect(page.locator('#bookmark-modal')).not.toHaveClass(/active/);
  const creates = await page.evaluate(() => (window as unknown as { __calls: { title?: string }[] }).__calls.filter((c) => c.title === 'New one').length);
  expect(creates).toBe(1);
});
