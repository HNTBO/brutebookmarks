import { test, expect, type Page } from './fixtures/browser';

// #40 / #42: a cached account library must not outlive its session or be
// shown to, adopted by, or merged into someone else's account.

const ACCOUNT_A_CACHE = [{
  id: 'a-cat', name: 'Account A library', order: 1,
  bookmarks: [{ id: 'a-bk', title: 'A private link', url: 'https://private-a.example/', iconPath: null, order: 1 }],
}];

interface Scenario {
  user: { id: string } | null;
  cacheOwner: string | null;
  live: { categories: unknown[]; bookmarks: unknown[] };
  mode?: 'sync' | 'local';
  cache?: unknown;
}

async function setup(page: Page, scenario: Scenario): Promise<void> {
  await page.addInitScript((args: Scenario & { cache: unknown }) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('appMode', args.mode ?? 'sync');
    localStorage.setItem('speedDialData', JSON.stringify(args.cache));
    localStorage.setItem('speedDialTabGroups', '[]');
    localStorage.setItem('speedDialSnapshotMeta', JSON.stringify({
      version: 1, cachedAt: 1, snapshotDigest: 'fixture',
      ...(args.cacheOwner ? { ownerId: args.cacheOwner } : {}),
    }));
  }, { ...scenario, cache: scenario.cache ?? ACCOUNT_A_CACHE });

  await page.addInitScript(() => {
    // Record every bookmark title that is ever painted, to catch a cache
    // that flashes on screen before ownership is checked.
    const seen = new Set<string>();
    (window as unknown as { __painted: Set<string> }).__painted = seen;
    new MutationObserver(() => {
      document.querySelectorAll<HTMLImageElement>('.bookmark-card img[alt]').forEach((img) => seen.add(img.alt));
    }).observe(document, { childList: true, subtree: true });
  });

  await page.addInitScript((args: Scenario) => {
    const listeners: Array<(state: { user: unknown }) => void> = [];
    const w = window as unknown as Record<string, unknown>;
    w.__BB_MOCK_CLERK__ = {
      user: args.user ? { ...args.user, hasImage: false, primaryEmailAddress: { emailAddress: 'fixture@test.local' } } : null,
      session: args.user ? { getToken: async () => null } : null,
      load: async () => {},
      addListener: (listener: (state: { user: unknown }) => void) => {
        listeners.push(listener);
        return () => {};
      },
      mountUserButton: (el: HTMLElement) => { el.innerHTML = '<button data-testid="mock-user">U</button>'; },
      mountSignIn: () => {},
    };
    w.__signOut = () => listeners.forEach((listener) => listener({ user: null }));
    w.__signIn = (id: string) => {
      const clerk = w.__BB_MOCK_CLERK__ as { user: unknown; session: unknown };
      clerk.user = { id, hasImage: false, primaryEmailAddress: { emailAddress: 'fixture@test.local' } };
      clerk.session = { getToken: async () => null };
      listeners.forEach((listener) => listener({ user: clerk.user }));
    };
    let index = 0;
    const callbacks: Array<(value: unknown) => void> = [];
    w.__pushCategories = (value: unknown) => callbacks[0]?.(value);
    w.__pushGroups = (value: unknown) => callbacks[1]?.(value);
    w.__pushBookmarks = (value: unknown) => callbacks[2]?.(value);
    w.__BB_MOCK_CONVEX_CLIENT__ = {
      setAuth: () => {},
      query: async () => null,
      mutation: async () => null,
      onUpdate: (_ref: unknown, _args: unknown, callback: (value: unknown) => void) => {
        index += 1;
        const current = index;
        callbacks[current - 1] = callback;
        const timer = setTimeout(() => {
          if (current === 1) callback(args.live.categories);
          if (current === 2) callback([]);
          if (current === 3) callback(args.live.bookmarks);
          if (current === 5) callback(null);
        }, 50);
        return () => clearTimeout(timer);
      },
    };
  }, scenario);
}

const cachedTitles = (page: Page) => page.evaluate(() => {
  const data = JSON.parse(localStorage.getItem('speedDialData') || '[]') as Array<{ bookmarks: Array<{ title: string }> }>;
  return data.flatMap((category) => category.bookmarks.map((bookmark) => bookmark.title));
});

const painted = (page: Page) => page.evaluate(() => [...(window as unknown as { __painted: Set<string> }).__painted]);

test('a signed-out load removes the previous account library without ever painting it', async ({ page }) => {
  await setup(page, { user: null, cacheOwner: 'user_a', live: { categories: [], bookmarks: [] } });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('speedDialData'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('speedDialSnapshotMeta'))).toBeNull();
  await expect(page.getByAltText('A private link')).toHaveCount(0);
  expect(await painted(page)).not.toContain('A private link');
});

test('the owner\'s cached library is painted once Clerk confirms them', async ({ page }) => {
  await setup(page, { user: { id: 'user_a' }, cacheOwner: 'user_a', live: { categories: [], bookmarks: [] } });
  // Live data never arrives here, so only the cache can paint the card.
  await page.addInitScript(() => {
    const w = window as unknown as { __BB_MOCK_CONVEX_CLIENT__: { onUpdate: unknown } };
    w.__BB_MOCK_CONVEX_CLIENT__.onUpdate = () => () => {};
  });
  await page.goto('/');
  await expect(page.getByAltText('A private link')).toBeVisible();
});

test('signing out clears the cached library immediately', async ({ page }) => {
  await setup(page, {
    user: { id: 'user_a' }, cacheOwner: 'user_a',
    live: {
      categories: [{ _id: 'a-cat', name: 'Account A library', order: 1 }],
      bookmarks: [{ _id: 'a-bk', categoryId: 'a-cat', title: 'A private link', url: 'https://private-a.example/', order: 1 }],
    },
  });
  await page.goto('/');
  await expect(page.getByAltText('A private link')).toBeVisible();
  await page.evaluate(() => (window as unknown as { __signOut(): void }).__signOut());
  await expect(page.getByAltText('A private link')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('speedDialData'))).toBeNull();

  // A late subscription update from the ended session must not re-cache it.
  await page.evaluate(() => {
    const w = window as unknown as { __pushCategories(v: unknown): void; __pushGroups(v: unknown): void; __pushBookmarks(v: unknown): void };
    // All three old subscriptions fire again, as a full rebuild would need.
    w.__pushCategories([{ _id: 'a-cat', name: 'Account A library', order: 1 }]);
    w.__pushGroups([]);
    w.__pushBookmarks([{ _id: 'a-bk', categoryId: 'a-cat', title: 'A private link', url: 'https://private-a.example/', order: 1 }]);
  });
  await page.waitForTimeout(300);
  await expect(page.getByAltText('A private link')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('speedDialData'))).toBeNull();

  // Signing in again (as anyone) in the same page starts from a fresh load.
  const reloaded = page.waitForEvent('load');
  await page.evaluate(() => (window as unknown as { __signIn(id: string): void }).__signIn('user_b'));
  await reloaded;
});

test('another account signing in never sees or caches the previous library', async ({ page }) => {
  await setup(page, {
    user: { id: 'user_b' }, cacheOwner: 'user_a',
    live: {
      categories: [{ _id: 'b-cat', name: 'Account B library', order: 1 }],
      bookmarks: [{ _id: 'b-bk', categoryId: 'b-cat', title: 'B link', url: 'https://b.example/', order: 1 }],
    },
  });
  await page.goto('/');
  await expect(page.getByAltText('B link')).toBeVisible();
  await expect(page.getByAltText('A private link')).toHaveCount(0);
  await expect.poll(() => cachedTitles(page)).toEqual(['B link']);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('speedDialSnapshotMeta')!).ownerId)).toBe('user_b');
  // No "save your existing bookmarks" offer for someone else's cache.
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/active/);
});

test('switching accounts in the same page clears the cache and reloads', async ({ page }) => {
  await setup(page, {
    user: { id: 'user_a' }, cacheOwner: 'user_a',
    live: {
      categories: [{ _id: 'a-cat', name: 'Account A library', order: 1 }],
      bookmarks: [{ _id: 'a-bk', categoryId: 'a-cat', title: 'A private link', url: 'https://private-a.example/', order: 1 }],
    },
  });
  await page.goto('/');
  await expect(page.getByAltText('A private link')).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('before-switch', '1'));
  const reloaded = page.waitForEvent('load');
  await page.evaluate(() => (window as unknown as { __signIn(id: string): void }).__signIn('user_b'));
  await reloaded;
  expect(await page.evaluate(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).type)).toBe('reload');
});

test('signing in from local mode keeps the local library until sign-in completes, then offers it', async ({ page }) => {
  const LOCAL = [{ id: 'c-local', name: 'My local stuff', order: 1, bookmarks: [{ id: 'b-local', title: 'Local only', url: 'https://local.example/', iconPath: null, order: 1 }] }];
  await setup(page, {
    mode: 'local', cache: LOCAL, user: null, cacheOwner: null,
    live: {
      categories: [{ _id: 'srv-c', name: 'Account stuff', order: 1 }],
      bookmarks: [{ _id: 'srv-b', categoryId: 'srv-c', title: 'Account link', url: 'https://account.example/', order: 1 }],
    },
  });
  await page.goto('/');
  await expect(page.getByAltText('Local only')).toBeVisible();
  await page.locator('#clerk-user-button').click();

  // While the sign-in form is up, the app stays in sync mode with the local library set aside.
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => localStorage.getItem('appMode'))).toBe('sync');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('speedDialLocalLibrary')!).categories[0].name)).toBe('My local stuff');

  await page.evaluate(() => (window as unknown as { __signIn(id: string): void }).__signIn('user_new'));
  await expect(page.locator('#confirm-modal-message')).toContainText('already has bookmarks');
  await page.locator('#confirm-modal-cancel').click();
  await expect(page.getByAltText('Account link')).toBeVisible();
  const aside = await page.evaluate(() => JSON.parse(localStorage.getItem('speedDialLocalLibrary')!));
  expect(aside.keptSeparate).toBe(true);
  expect(aside.categories[0].bookmarks[0].title).toBe('Local only');
});

test('without a confirmed sign-in, no render path shows the cached library (Clerk unavailable, resize)', async ({ page }) => {
  // No mock Clerk and no publishable key: Clerk never confirms anyone.
  await page.addInitScript((cache: unknown) => {
    const seen = new Set<string>();
    (window as unknown as { __painted: Set<string> }).__painted = seen;
    new MutationObserver(() => {
      document.querySelectorAll<HTMLImageElement>('.bookmark-card img[alt]').forEach((img) => seen.add(img.alt));
    }).observe(document, { childList: true, subtree: true });
    localStorage.setItem('appMode', 'sync');
    localStorage.setItem('speedDialData', JSON.stringify(cache));
    localStorage.setItem('speedDialSnapshotMeta', JSON.stringify({ version: 1, cachedAt: 1, snapshotDigest: 'x', ownerId: 'user_a' }));
  }, ACCOUNT_A_CACHE);
  await page.goto('/');
  await page.waitForTimeout(300);
  // Cross the mobile breakpoint both ways; each crossing re-renders the library.
  await page.setViewportSize({ width: 600, height: 800 });
  await page.waitForTimeout(200);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(200);
  expect(await painted(page)).not.toContain('A private link');
});

test('an account cache with no recorded owner is never shown to the signed-in account', async ({ page }) => {
  // Written by an older version: no ownerId. Account B is signed in now.
  await setup(page, { user: { id: 'user_b' }, cacheOwner: null, live: { categories: [], bookmarks: [] } });
  await page.addInitScript(() => {
    const w = window as unknown as { __BB_MOCK_CONVEX_CLIENT__: { onUpdate: unknown } };
    w.__BB_MOCK_CONVEX_CLIENT__.onUpdate = () => () => {}; // offline: live data never arrives
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('speedDialData'))).toBeNull();
  await page.waitForTimeout(300);
  expect(await painted(page)).not.toContain('A private link');
});

test('signing out after another tab switched to local mode shows that device library', async ({ page }) => {
  await setup(page, {
    user: { id: 'user_a' }, cacheOwner: 'user_a',
    live: {
      categories: [{ _id: 'a-cat', name: 'Account A library', order: 1 }],
      bookmarks: [{ _id: 'a-bk', categoryId: 'a-cat', title: 'A private link', url: 'https://private-a.example/', order: 1 }],
    },
  });
  await page.goto('/');
  await expect(page.getByAltText('A private link')).toBeVisible();

  // Another tab switches this browser to local mode and restores the device library.
  const device = [{ id: 'd-cat', name: 'Device', order: 1, bookmarks: [{ id: 'd-bk', title: 'Device link', url: 'https://device.example/', iconPath: null }] }];
  await page.evaluate((data) => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify(data));
    localStorage.removeItem('speedDialSnapshotMeta');
  }, device);

  await Promise.all([
    page.waitForEvent('load'),
    page.evaluate(() => (window as unknown as { __signOut(): void }).__signOut()),
  ]);
  await expect(page.getByAltText('Device link')).toBeVisible();
  await expect(page.getByAltText('A private link')).toHaveCount(0);
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('speedDialData')))!)).toEqual(device);
});

const LOCAL_LIBRARY = [{ id: 'c-local', name: 'My local stuff', order: 1, bookmarks: [{ id: 'b-local', title: 'Local only', url: 'https://local.example/', iconPath: null, order: 1 }] }];

const addLocalBookmark = (page: Page, title: string) => page.evaluate(async (name) => {
  const store = await import('/src/data/store.ts');
  await store.createBookmark('c-local', name, `https://${name.toLowerCase().replace(/ /g, '-')}.example/`, null);
}, title);

test('a bookmark added while sign-in is open is kept when sign-in completes', async ({ page }) => {
  await setup(page, {
    mode: 'local', cache: LOCAL_LIBRARY, user: null, cacheOwner: null,
    live: { categories: [], bookmarks: [] },
  });
  await page.goto('/');
  await expect(page.getByAltText('Local only')).toBeVisible();
  await page.locator('#clerk-user-button').click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('appMode'))).toBe('sync');

  await addLocalBookmark(page, 'Added during sign in');
  await page.evaluate(() => (window as unknown as { __signIn(id: string): void }).__signIn('user_new'));
  await expect(page.locator('#confirm-modal-message')).toContainText('Save your 2 local bookmarks');
  const aside = await page.evaluate(() => JSON.parse(localStorage.getItem('speedDialLocalLibrary')!));
  expect(aside.categories[0].bookmarks.map((b: { title: string }) => b.title)).toEqual(['Local only', 'Added during sign in']);
});

test('after sign-out, undo cannot bring back the account\'s bookmarks', async ({ page }) => {
  await setup(page, {
    user: { id: 'user_a' }, cacheOwner: 'user_a',
    live: {
      categories: [{ _id: 'a-cat', name: 'Account A library', order: 1 }],
      bookmarks: [{ _id: 'a-bk', categoryId: 'a-cat', title: 'A private link', url: 'https://private-a.example/', order: 1 }],
    },
  });
  await page.goto('/');
  await expect(page.getByAltText('A private link')).toBeVisible();
  // The account deletes its category, which records an undo step.
  await page.evaluate(async () => (await import('/src/data/store.ts')).deleteCategory('a-cat'));
  await page.evaluate(() => (window as unknown as { __signOut(): void }).__signOut());
  await expect(page.getByAltText('A private link')).toHaveCount(0);

  await page.evaluate(async () => (await import('/src/features/undo.ts')).undo());
  await page.waitForTimeout(200);
  await expect(page.getByAltText('A private link')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('speedDialData'))).toBeNull();
});
