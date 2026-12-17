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
}

async function setup(page: Page, scenario: Scenario): Promise<void> {
  await page.addInitScript((args: Scenario & { cache: unknown }) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('appMode', 'sync');
    localStorage.setItem('speedDialData', JSON.stringify(args.cache));
    localStorage.setItem('speedDialTabGroups', '[]');
    localStorage.setItem('speedDialSnapshotMeta', JSON.stringify({
      version: 1, cachedAt: 1, snapshotDigest: 'fixture',
      ...(args.cacheOwner ? { ownerId: args.cacheOwner } : {}),
    }));
  }, { ...scenario, cache: ACCOUNT_A_CACHE });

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
    let index = 0;
    w.__BB_MOCK_CONVEX_CLIENT__ = {
      setAuth: () => {},
      query: async () => null,
      mutation: async () => null,
      onUpdate: (_ref: unknown, _args: unknown, callback: (value: unknown) => void) => {
        index += 1;
        const current = index;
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

test('a signed-out load removes the previous account library from the browser', async ({ page }) => {
  await setup(page, { user: null, cacheOwner: 'user_a', live: { categories: [], bookmarks: [] } });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('speedDialData'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('speedDialSnapshotMeta'))).toBeNull();
  await expect(page.getByAltText('A private link')).toHaveCount(0);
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
