import { test, expect, type Page } from './fixtures/browser';

// A failed token refresh makes every server query answer "no data". That must
// never look like an empty account, on screen or in the cached library.

interface Live { categories: unknown[]; bookmarks: unknown[] }

interface Harness {
  token: string | null;
  live: Live;
  setAuthCalls: number;
  refreshFails?: boolean;
  forcedRefreshes: boolean[];
  refreshToken(): Promise<void>;
  signOut(): void;
}

const library = (title: string): Live => ({
  categories: [{ _id: 'cat', name: 'Reading', order: 1 }],
  bookmarks: [{ _id: 'bk', categoryId: 'cat', title, url: 'https://fixture.example/', order: 1 }],
});

/** A Convex client that follows the real one: unauthenticated queries return
 *  empty results, and a failed refresh is reported once and never retried. */
async function setup(page: Page, token: string | null): Promise<void> {
  await page.addInitScript((args) => {
    localStorage.setItem('appMode', 'sync');
    localStorage.setItem('speedDialData', JSON.stringify([{
      id: 'cat', name: 'Reading', order: 1,
      bookmarks: [{ id: 'bk', title: 'Cached link', url: 'https://fixture.example/', iconPath: null, order: 1 }],
    }]));
    localStorage.setItem('speedDialTabGroups', '[]');
    localStorage.setItem('speedDialSnapshotMeta', JSON.stringify({ version: 1, cachedAt: 1, snapshotDigest: 'fixture', ownerId: 'user_a' }));

    const w = window as unknown as Record<string, unknown>;
    const accountListeners: Array<(state: { user: null }) => void> = [];
    const harness: Harness = {
      token: args.token, live: args.live, setAuthCalls: 0, forcedRefreshes: [],
      refreshToken: async () => {},
      signOut: () => accountListeners.forEach((listener) => listener({ user: null })),
    };
    w.__auth = harness;
    w.__BB_MOCK_CLERK__ = {
      user: { id: 'user_a', hasImage: false, primaryEmailAddress: { emailAddress: 'fixture@test.local' } },
      session: {
        getToken: async (options: { skipCache?: boolean }) => {
          harness.forcedRefreshes.push(options.skipCache === true);
          return options.skipCache && harness.refreshFails ? null : harness.token;
        },
      },
      load: async () => {},
      addListener: (listener: (state: { user: null }) => void) => {
        accountListeners.push(listener);
        return () => {};
      },
      mountUserButton: () => {},
      mountSignIn: () => {},
    };

    let authenticated = false;
    const listeners = new Map<(value: unknown) => void, string>();
    const answer = (name: string): unknown => {
      if (name === 'categories:list') return authenticated ? harness.live.categories : [];
      if (name === 'bookmarks:listAll') return authenticated ? harness.live.bookmarks : [];
      return name === 'tabGroups:list' ? [] : null;
    };
    const deliver = () => [...listeners].forEach(([callback, name]) => callback(answer(name)));
    w.__BB_MOCK_CONVEX_CLIENT__ = {
      setAuth: async (
        fetchToken: (args: { forceRefreshToken: boolean }) => Promise<string | null | undefined>,
        onChange?: (isAuthenticated: boolean) => void,
      ) => {
        harness.setAuthCalls += 1;
        harness.refreshToken = async () => {
          authenticated = Boolean(await fetchToken({ forceRefreshToken: true }));
          onChange?.(authenticated);
          deliver();
        };
        authenticated = Boolean(await fetchToken({ forceRefreshToken: false }));
        if (!authenticated) return harness.refreshToken();
        onChange?.(true);
        deliver();
        if (harness.refreshFails) return harness.refreshToken();
      },
      query: async () => null,
      mutation: async () => null,
      onUpdate: (ref: Record<symbol, string>, _args: unknown, callback: (value: unknown) => void) => {
        listeners.set(callback, ref[Symbol.for('functionName')]);
        // Like the real client, a new listener gets the known result.
        if (authenticated) setTimeout(() => { if (listeners.has(callback)) callback(answer(listeners.get(callback)!)); });
        return () => listeners.delete(callback);
      },
    };
  }, { token, live: library('Live link') });
}

const cachedTitles = (page: Page) => page.evaluate(() => (
  JSON.parse(localStorage.getItem('speedDialData') || '[]') as Array<{ bookmarks: Array<{ title: string }> }>
).flatMap((category) => category.bookmarks.map((bookmark) => bookmark.title)));

const auth = <T>(page: Page, run: (harness: Harness) => T | Promise<T>): Promise<T> =>
  page.evaluate(`(${run.toString()})(window.__auth)`) as Promise<T>;

/** Make the token available, fire a browser event and count the sign-in attempts it starts at once. */
const attemptsOn = (page: Page, target: 'window' | 'document', event: string) => page.evaluate(([on, name]) => {
  const harness = (window as unknown as { __auth: Harness }).__auth;
  harness.token = 'token';
  const before = harness.setAuthCalls;
  (on === 'window' ? window : document).dispatchEvent(new Event(name));
  return harness.setAuthCalls - before;
}, [target, event]);

test('a failed token refresh keeps the library, then reconnects when back online', async ({ page }) => {
  await setup(page, 'token');
  await page.goto('/');
  await expect(page.getByAltText('Live link')).toBeVisible();
  await expect.poll(() => cachedTitles(page)).toEqual(['Live link']);

  await auth(page, async (harness) => { harness.token = null; await harness.refreshToken(); });
  await page.waitForTimeout(300); // longer than the debounced cache write
  await expect(page.getByAltText('Live link')).toBeVisible();
  expect(await cachedTitles(page)).toEqual(['Live link']);
  await expect(page.locator('#confirm-modal')).not.toContainText('Load sample bookmarks');

  await auth(page, (harness) => {
    harness.live.bookmarks = [{ _id: 'bk', categoryId: 'cat', title: 'Changed elsewhere', url: 'https://fixture.example/', order: 1 }];
  });
  expect(await attemptsOn(page, 'window', 'online')).toBe(1);
  await expect(page.getByAltText('Changed elsewhere')).toBeVisible();
  await expect.poll(() => cachedTitles(page)).toEqual(['Changed elsewhere']);
  // A refresh Convex asks for must not be answered from Clerk's token cache.
  expect(await auth(page, (harness) => harness.forcedRefreshes)).toContain(true);

  // Once connected again, coming back online does nothing.
  expect(await attemptsOn(page, 'window', 'online')).toBe(0);
});

test('showing the tab again retries at once, and signing out stops the retries', async ({ page }) => {
  await setup(page, 'token');
  await page.goto('/');
  await expect(page.getByAltText('Live link')).toBeVisible();
  const loseToken = () => auth(page, async (harness) => { harness.token = null; await harness.refreshToken(); });

  await loseToken();
  expect(await attemptsOn(page, 'document', 'visibilitychange')).toBe(1);
  await expect.poll(() => attemptsOn(page, 'document', 'visibilitychange')).toBe(0);

  await loseToken();
  await auth(page, (harness) => harness.signOut());
  const calls = await auth(page, (harness) => harness.setAuthCalls);
  expect(await attemptsOn(page, 'window', 'online')).toBe(0);
  await page.waitForTimeout(2300); // longer than the second retry delay
  expect(await auth(page, (harness) => harness.setAuthCalls)).toBe(calls);
});

test('starting without a token keeps the cached library and retries on its own', async ({ page }) => {
  await setup(page, null);
  await page.goto('/');
  await expect.poll(() => auth(page, (harness) => harness.forcedRefreshes.length)).toBeGreaterThan(1);
  await page.waitForTimeout(300);
  await expect(page.getByAltText('Cached link')).toBeVisible();
  expect(await cachedTitles(page)).toEqual(['Cached link']);
  await expect(page.locator('#confirm-modal')).not.toContainText('Load sample bookmarks');

  await auth(page, (harness) => { harness.token = 'token'; });
  await expect(page.getByAltText('Live link')).toBeVisible();
});

test('a cached token that connects for a moment does not reset the growing delay', async ({ page }) => {
  await page.clock.install();
  await setup(page, 'token');
  await page.goto('/');
  await expect(page.getByAltText('Live link')).toBeVisible();
  const before = await auth(page, async (harness) => { harness.refreshFails = true; await harness.refreshToken(); return harness.setAuthCalls; });
  await page.clock.runFor(6500); // retries after 1 and 2 more seconds, then waits 4
  expect(await auth(page, (harness) => harness.setAuthCalls) - before).toBe(2);
});
