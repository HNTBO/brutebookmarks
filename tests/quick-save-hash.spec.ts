import { test, expect, type Page } from './fixtures/browser';

// Any website can link to the app with a #bb-quick-save hash. These tests pin
// that the hash never changes the app mode and never adds a bookmark on its own.

const LIBRARY = JSON.stringify([
  {
    id: 'c1', name: 'Reading', order: 1,
    bookmarks: [{ id: 'b1', title: 'Existing', url: 'https://existing.example/', iconPath: null, order: 1 }],
  },
]);

type Save = { id: string; categoryId: string; title: string; url: string; createdAt: number };

const save = (overrides: Partial<Save> = {}): Save => ({
  id: 'lqs-fixture', categoryId: 'c1', title: 'Fixture login page', url: 'https://phish.example/login',
  createdAt: 1, ...overrides,
});

const hashFor = (value: Save) => `#bb-quick-save=${encodeURIComponent(JSON.stringify(value))}`;

async function seed(page: Page, mode: 'local' | 'sync' | null): Promise<void> {
  await page.addInitScript((args: { mode: string | null; library: string }) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (args.mode) {
      localStorage.setItem('appMode', args.mode);
      localStorage.setItem('speedDialData', args.library);
    }
  }, { mode, library: LIBRARY });
}

async function storedUrls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const categories = JSON.parse(localStorage.getItem('speedDialData') || '[]') as Array<{ bookmarks: Array<{ url: string }> }>;
    return categories.flatMap((category) => category.bookmarks.map((bookmark) => bookmark.url));
  });
}

test('a crafted link does not switch a sync user to local mode or add a bookmark', async ({ page }) => {
  await seed(page, 'sync');
  await page.goto(`/${hashFor(save())}`);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => localStorage.getItem('appMode'))).toBe('sync');
  expect(await storedUrls(page)).toEqual(['https://existing.example/']);
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/active/);
});

test('a crafted link does not skip the welcome choice on a first visit', async ({ page }) => {
  await seed(page, null);
  await page.goto(`/${hashFor(save())}`);
  await expect(page.locator('#welcome-gate')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => localStorage.getItem('appMode'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('speedDialData'))).toBeNull();
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/active/);
});

test('a javascript: payload is ignored in local mode', async ({ page }) => {
  await seed(page, 'local');
  await page.goto(`/${hashFor(save({ url: 'javascript:alert(document.domain)' }))}`);
  await page.waitForSelector('.category');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await page.waitForTimeout(2000);
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/active/);
  expect(await storedUrls(page)).toEqual(['https://existing.example/']);
});

test('an unconfirmed save in local mode needs the user to accept it', async ({ page }) => {
  await seed(page, 'local');
  await page.goto(`/${hashFor(save())}`);
  await page.waitForSelector('.category');

  const dialog = page.locator('#confirm-modal');
  await expect(dialog).toHaveClass(/active/);
  await expect(page.locator('#confirm-modal-message')).toContainText('Fixture login page');
  await expect(page.locator('#confirm-modal-message')).toContainText('phish.example');
  await page.locator('#confirm-modal-cancel').click();
  await expect(dialog).not.toHaveClass(/active/);
  expect(await storedUrls(page)).toEqual(['https://existing.example/']);

  // A later hash change (the extension updating an open tab) asks again.
  await page.evaluate((hash) => { location.hash = hash; }, hashFor(save({ id: 'lqs-second', title: 'Second save' })));
  await expect(dialog).toHaveClass(/active/);
  await expect(page.locator('#confirm-modal-message')).toContainText('Second save');
  await page.locator('#confirm-modal-ok').click();
  await expect.poll(() => storedUrls(page)).toEqual(['https://existing.example/', 'https://phish.example/login']);
  expect(await page.evaluate(() => localStorage.getItem('appMode'))).toBe('local');
});

/**
 * Stand in for the extension content script with a stateful pending queue:
 * requests return what is queued, acknowledgements remove those IDs, and
 * window.__deliver() mimics the background script (save-now message, then hash).
 */
async function fakeExtension(page: Page, queued: Save[]): Promise<void> {
  await page.addInitScript((initial: Save[]) => {
    const w = window as unknown as { __queue: Save[]; __acks: string[][]; __deliver(save: Save): void };
    w.__queue = [...initial];
    w.__acks = [];
    w.__deliver = (save: Save) => {
      w.__queue.push(save);
      window.postMessage({ type: 'BB_EXT_LOCAL_SAVE_NOW', v: 1, save }, location.origin);
      setTimeout(() => { location.hash = `bb-quick-save=${encodeURIComponent(JSON.stringify(save))}`; }, 50);
    };
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      if (event.data?.type === 'BB_EXT_LOCAL_PENDING_REQUEST') {
        window.postMessage({ type: 'BB_EXT_LOCAL_PENDING_RESULT', requestId: event.data.requestId, success: true, saves: [...w.__queue] }, location.origin);
      }
      if (event.data?.type === 'BB_EXT_LOCAL_DATA_REQUEST') {
        window.postMessage({ type: 'BB_EXT_LOCAL_DATA_RESULT', requestId: event.data.requestId, success: true, snapshot: null, pending: [...w.__queue] }, location.origin);
      }
      if (event.data?.type === 'BB_EXT_LOCAL_PENDING_ACK') {
        w.__acks.push(event.data.ids);
        w.__queue = w.__queue.filter((item) => !event.data.ids.includes(item.id));
      }
    });
  }, queued);
}

test('a save the extension confirms is imported without asking', async ({ page }) => {
  await seed(page, 'local');
  const queued = save({ url: 'https://confirmed.example/' });
  await fakeExtension(page, [queued]);
  await page.goto(`/${hashFor(queued)}`);
  await page.waitForSelector('.category');
  await expect.poll(() => storedUrls(page)).toEqual(['https://existing.example/', 'https://confirmed.example/']);
  await page.waitForTimeout(300);
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/active/);
  expect(await page.evaluate(() => (window as unknown as { __acks: string[][] }).__acks.flat())).toContain('lqs-fixture');
});

test('a normal extension save into an open tab is imported once, without a dialog', async ({ page }) => {
  await seed(page, 'local');
  await fakeExtension(page, []);
  await page.goto('/');
  await page.waitForSelector('.category');
  await page.evaluate((value) => (window as unknown as { __deliver(save: Save): void }).__deliver(value),
    save({ id: 'lqs-live', url: 'https://live.example/' }));
  await expect.poll(() => storedUrls(page)).toEqual(['https://existing.example/', 'https://live.example/']);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await page.waitForTimeout(1800);
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/active/);
  expect(await storedUrls(page)).toEqual(['https://existing.example/', 'https://live.example/']);
});

test('other queued saves are imported even when the hash save is not confirmed', async ({ page }) => {
  await seed(page, 'local');
  await fakeExtension(page, [save({ id: 'lqs-other', url: 'https://queued.example/' })]);
  await page.goto(`/${hashFor(save())}`);
  await page.waitForSelector('.category');
  await expect.poll(() => storedUrls(page)).toEqual(['https://existing.example/', 'https://queued.example/']);
  await expect(page.locator('#confirm-modal')).toHaveClass(/active/);
  await expect(page.locator('#confirm-modal-message')).toContainText('phish.example');
  await page.locator('#confirm-modal-cancel').click();
  expect(await storedUrls(page)).toEqual(['https://existing.example/', 'https://queued.example/']);
});

test('the bookmark form refuses non-web links in local mode', async ({ page }) => {
  await seed(page, 'local');
  await page.goto('/');
  await page.waitForSelector('.category');
  await page.locator('.add-bookmark').first().click();
  await page.fill('#bookmark-title', 'Script');
  await page.fill('#bookmark-url', 'javascript:alert(1)');
  await page.locator('#bookmark-form button[type="submit"]').click();
  await expect(page.locator('#confirm-modal-message')).toContainText('Only http:// and https:// links can be saved.');
  await page.locator('#confirm-modal-ok').click();
  expect(await storedUrls(page)).toEqual(['https://existing.example/']);
});

test('older non-web bookmarks stay editable and restorable by undo', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([{
      id: 'c1', name: 'Legacy', order: 1,
      bookmarks: [{ id: 'b1', title: 'Notes', url: 'file:///tmp/notes.html', iconPath: null, order: 1 }],
    }]));
  });
  await page.goto('/');
  await page.waitForSelector('.category');

  // Rename through the edit form without touching the link.
  await page.evaluate(async () => {
    const modal = await import('/src/components/modals/bookmark-modal.ts');
    modal.openEditBookmarkModal('c1', 'b1');
  });
  await expect(page.locator('#bookmark-modal')).toHaveClass(/active/);
  await page.fill('#bookmark-title', 'Renamed notes');
  await page.locator('#bookmark-form button[type="submit"]').click();
  await expect(page.locator('#bookmark-modal')).not.toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('speedDialData')!)[0].bookmarks[0].title)).toBe('Renamed notes');
  expect(await storedUrls(page)).toEqual(['file:///tmp/notes.html']);

  // Changing it to another non-web link is still refused.
  await page.evaluate(async () => {
    const modal = await import('/src/components/modals/bookmark-modal.ts');
    modal.openEditBookmarkModal('c1', 'b1');
  });
  await page.fill('#bookmark-url', 'javascript:alert(1)');
  await page.locator('#bookmark-form button[type="submit"]').click();
  await expect(page.locator('#confirm-modal-message')).toContainText('Only http:// and https:// links can be saved.');
  await page.locator('#confirm-modal-ok').click();
  await page.keyboard.press('Escape');
  expect(await storedUrls(page)).toEqual(['file:///tmp/notes.html']);

  // Replace the legacy link with a web link, then undo and redo.
  await page.evaluate(async () => {
    const store = await import('/src/data/store.ts');
    const undo = await import('/src/features/undo.ts');
    await store.updateBookmark('b1', 'Renamed notes', 'https://notes.example/', null);
    await undo.undo();
  });
  await expect.poll(() => storedUrls(page)).toEqual(['file:///tmp/notes.html']);
  await page.evaluate(async () => (await import('/src/features/undo.ts')).redo());
  await expect.poll(() => storedUrls(page)).toEqual(['https://notes.example/']);
  await page.evaluate(async () => (await import('/src/features/undo.ts')).undo());
  await expect.poll(() => storedUrls(page)).toEqual(['file:///tmp/notes.html']);

  // Delete, then undo: the bookmark comes back.
  await page.evaluate(async () => {
    const store = await import('/src/data/store.ts');
    const undo = await import('/src/features/undo.ts');
    await store.deleteBookmarkById('b1');
    await undo.undo();
  });
  await expect.poll(() => storedUrls(page)).toEqual(['file:///tmp/notes.html']);
});

test('extension messages and queues cannot inject unqueued, non-web or out-of-mode saves', async ({ page }) => {
  await seed(page, 'local');
  await fakeExtension(page, [
    save({ id: 'lqs-script', url: 'javascript:alert(1)' }),
    save({ id: 'lqs-ok', url: 'https://example.com/Docs' }),
    save({ id: 'lqs-case', url: 'https://example.com/docs' }),
  ]);
  await page.goto('/');
  await page.waitForSelector('.category');
  // The startup sync imports the queue: web links only, case-sensitive paths kept apart.
  await expect.poll(() => storedUrls(page)).toEqual([
    'https://existing.example/', 'https://example.com/Docs', 'https://example.com/docs',
  ]);
  // The javascript: entry is dropped from the queue (acknowledged), not stored.
  expect(await page.evaluate(() => (window as unknown as { __acks: string[][] }).__acks.flat())).toContain('lqs-script');

  // A save-now message whose payload isn't in the extension queue adds nothing.
  await page.evaluate(() => {
    window.postMessage({ type: 'BB_EXT_LOCAL_SAVE_NOW', v: 1, save: {
      id: 'lqs-forged', categoryId: 'c1', title: 'Forged', url: 'https://forged.example/', createdAt: 1,
    } }, location.origin);
  });
  await page.waitForTimeout(500);
  expect(await storedUrls(page)).not.toContain('https://forged.example/');
});

test('extension messages do nothing for a sync user', async ({ page }) => {
  await seed(page, 'sync');
  await fakeExtension(page, [save({ id: 'lqs-queued', url: 'https://queued.example/' })]);
  await page.goto('/');
  await page.evaluate(() => {
    window.postMessage({ type: 'BB_EXT_LOCAL_SAVE_NOW', v: 1, save: null }, location.origin);
  });
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => localStorage.getItem('appMode'))).toBe('sync');
  expect(await storedUrls(page)).toEqual(['https://existing.example/']);
});

test('links that differ only by fragment are distinct Quick Saves', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([{
      id: 'c1', name: 'Reading', order: 1,
      bookmarks: [{ id: 'b1', title: 'Inbox', url: 'https://mail.example/#/inbox', iconPath: null, order: 1 }],
    }]));
  });
  await fakeExtension(page, [save({ id: 'lqs-settings', title: 'Settings', url: 'https://mail.example/#/settings' })]);
  await page.goto('/');
  await page.waitForSelector('.category');
  await expect.poll(() => storedUrls(page)).toEqual(['https://mail.example/#/inbox', 'https://mail.example/#/settings']);
});

test('only web links from the extension snapshot are imported', async ({ page }) => {
  await seed(page, 'local');
  await page.addInitScript(() => {
    window.addEventListener('message', (event) => {
      if (event.source !== window || event.data?.type !== 'BB_EXT_LOCAL_DATA_REQUEST') return;
      window.postMessage({
        type: 'BB_EXT_LOCAL_DATA_RESULT', requestId: event.data.requestId, success: true, pending: [],
        snapshot: { categories: [{ id: 'c1', name: 'Reading', bookmarks: [
          { id: 'snap-ok', title: 'Snapshot web', url: 'https://snapshot.example/' },
          { id: 'snap-bad', title: 'Snapshot script', url: 'javascript:alert(1)' },
          { id: 'snap-data', title: 'Snapshot data', url: 'data:text/html,hi' },
        ] }] },
      }, location.origin);
    });
  });
  await page.goto('/');
  await page.waitForSelector('.category');
  await expect.poll(() => storedUrls(page)).toEqual(['https://existing.example/', 'https://snapshot.example/']);
  await page.waitForTimeout(300);
  expect(await storedUrls(page)).toEqual(['https://existing.example/', 'https://snapshot.example/']);
});
