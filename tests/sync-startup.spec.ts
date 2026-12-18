import { test, expect, type Page } from './fixtures/browser';
import { selectBackup } from './fixtures/import';
import { IMPORT_CAPACITY } from '../src/shared/import-capacity';

test('sync Replace only retries a confirmed byte-limit failure and preserves the library on failure', async ({ page }) => {
  await setupSyncStartupScenario(page, {
    localData: null, localGroups: [], localMeta: null, watermarkResponse: null, watermarkDelayMs: 0,
    emitLiveData: true, liveDelayMs: 0, live: {
      categories: [{ _id: 'old', name: 'Existing library', order: 1 }], tabGroups: [],
      bookmarks: [{ _id: 'old-link', categoryId: 'old', title: 'Existing link', url: 'https://fixture.example/', order: 1 }],
    },
  });
  const requests: { replace: boolean; data: { bookmarks: { title: string; url: string; iconPath?: string }[] }[] }[] = [];
  await page.routeWebSocket(/\/sync$/, socket => {
    socket.onMessage(message => {
      const packet = JSON.parse(message.toString());
      if (packet.type !== 'Mutation') return;
      expect(packet.udfPath).toBe('bookmarks:importBulk');
      requests.push(packet.args[0]);
      socket.send(JSON.stringify({
        type: 'MutationResponse', requestId: packet.requestId, success: false, logLines: [],
        result: '[Request ID: fixture] Server Error',
        ...(requests.length === 1 && { errorData: IMPORT_CAPACITY }),
      }));
    });
  });
  await page.goto('/');
  await expect(page.getByAltText('Existing link')).toBeVisible();
  await page.evaluate(async () => {
    const fixture = '/tests/fixtures/import.ts';
    (await import(fixture)).connectImportTransport();
  });
  const link = { title: 'New link', url: 'https://fixture.example/new' };
  await selectBackup(page, [{ name: 'New', bookmarks: [{ ...link, iconPath: 'data:image/png;base64,YQ==' }] }]);
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Retry without images' })).toBeVisible();
  expect(requests).toHaveLength(1);
  await page.getByRole('button', { name: 'Retry without images' }).click();
  await expect(page.locator('#confirm-modal-message')).toContainText('Server Error');
  expect(requests[1]).toEqual({ replace: true, data: [{ name: 'New', bookmarks: [link] }] });
  await expect(page.getByAltText('Existing link')).toBeVisible();
  await page.click('#confirm-modal-ok');

  // Same file with images, but a redacted unrelated failure has no retry.
  await selectBackup(page, [{ name: 'New', bookmarks: [{ ...link, iconPath: 'data:image/png;base64,YQ==' }] }]);
  await page.getByRole('button', { name: 'Append', exact: true }).click();
  await expect(page.locator('#confirm-modal-message')).toContainText('Server Error');
  await expect(page.getByRole('button', { name: 'Retry without images' })).toHaveCount(0);
  expect(requests).toHaveLength(3);
});

type LocalCategorySeed = Array<{
  id: string;
  name: string;
  order: number;
  bookmarks: Array<{
    id: string;
    title: string;
    url: string;
    iconPath: string | null;
    order: number;
  }>;
}>;

type WatermarkResponse =
  | { source: 'watermark'; revision: number; updatedAt: number }
  | { source: 'legacyDigest'; digest: string; revision: number; updatedAt: number }
  | null;

interface StartupScenario {
  localData: LocalCategorySeed | null;
  localGroups: Array<{ id: string; name: string; order: number }>;
  localMeta: {
    version: 1;
    cachedAt: number;
    snapshotDigest: string;
    watermarkRevision?: number;
    watermarkUpdatedAt?: number;
    ownerId?: string;
  } | null;
  watermarkResponse: WatermarkResponse;
  watermarkDelayMs: number;
  emitLiveData: boolean;
  liveDelayMs: number;
  live: {
    categories: Array<{ _id: string; name: string; order: number; groupId?: string | null }>;
    bookmarks: Array<{ _id: string; title: string; url: string; iconPath?: string | null; order: number; categoryId: string }>;
    tabGroups: Array<{ _id: string; name: string; order: number }>;
  };
}

async function setupSyncStartupScenario(page: Page, scenario: StartupScenario): Promise<void> {
  await page.addInitScript((args: StartupScenario) => {
    localStorage.setItem('appMode', 'sync');

    if (args.localData) {
      localStorage.setItem('speedDialData', JSON.stringify(args.localData));
    } else {
      localStorage.removeItem('speedDialData');
    }

    localStorage.setItem('speedDialTabGroups', JSON.stringify(args.localGroups));

    if (args.localMeta) {
      localStorage.setItem('speedDialSnapshotMeta', JSON.stringify(args.localMeta));
    } else {
      localStorage.removeItem('speedDialSnapshotMeta');
    }

    (window as any).__BB_MOCK_CLERK__ = {
      user: {
        id: 'u_test',
        hasImage: true,
        primaryEmailAddress: { emailAddress: 'startup@test.local' },
      },
      session: {
        getToken: async () => null,
      },
      load: async () => {},
      addListener: () => () => {},
      mountUserButton: (el: HTMLElement) => {
        el.innerHTML = '<button data-testid="mock-user">U</button>';
      },
      mountSignIn: () => {},
    };

    let subscriptionIndex = 0;
    (window as any).__BB_MOCK_CONVEX_CLIENT__ = {
      setAuth: () => {},
      query: async () => {
        if (args.watermarkDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, args.watermarkDelayMs));
        }
        return args.watermarkResponse;
      },
      mutation: async () => null,
      onUpdate: (_ref: unknown, _queryArgs: unknown, callback: (value: unknown) => void) => {
        subscriptionIndex += 1;
        const current = subscriptionIndex;
        if (!args.emitLiveData) {
          return () => {};
        }

        const timer = window.setTimeout(() => {
          // Activation order in store.ts:
          // 1 categories, 2 tabGroups, 3 bookmarks, 4 syncMeta, 5 preferences
          if (current === 1) callback(args.live.categories);
          if (current === 2) callback(args.live.tabGroups);
          if (current === 3) callback(args.live.bookmarks);
          if (current === 4 && args.watermarkResponse?.source === 'watermark') callback(args.watermarkResponse);
          if (current === 5) callback(null);
        }, args.liveDelayMs);

        return () => {
          clearTimeout(timer);
        };
      },
    };
  }, scenario);
}

async function getStartupMeasureNames(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    performance
      .getEntriesByType('measure')
      .map((m) => m.name)
      .filter((name) => name.startsWith('bb:start:')),
  );
}

test('sync saves the manual Lucide choice after an earlier favicon lookup completes', async ({ page }) => {
  await setupSyncStartupScenario(page, {
    localData: null, localGroups: [], localMeta: null, watermarkResponse: null, watermarkDelayMs: 0,
    emitLiveData: true, liveDelayMs: 0, live: {
      categories: [{ _id: 'lab', name: 'Home lab', order: 1 }], tabGroups: [],
      bookmarks: [{ _id: 'router', categoryId: 'lab', title: 'Router console', url: 'https://router.example/', order: 1 }],
    },
  });
  await page.goto('/');
  const router = page.locator('.bookmark-card').filter({ has: page.getByAltText('Router console') });
  await router.getByRole('button', { name: 'Edit bookmark' }).press('Enter');
  await expect(page.getByRole('dialog', { name: 'Edit Bookmark' }).getByLabel('URL', { exact: true }))
    .toHaveValue('https://router.example/');
  await page.evaluate(() => {
    Object.assign(window.__BB_MOCK_CONVEX_CLIENT__!, {
      action: () => new Promise(resolve => {
        window.addEventListener('finish-lookup', () => resolve({ iconUrl: 'https://router.example/favicon.ico', source: 'favicon-ico' }), { once: true });
      }),
      mutation: async (_ref: unknown, args: unknown) => sessionStorage.setItem('saved-mutation', JSON.stringify(args)),
    });
  });
  await page.getByRole('button', { name: 'Use Favicon' }).click();
  await expect(page.locator('#favicon-status')).toHaveText('Finding favicon…');
  await page.getByRole('button', { name: 'Lucide Icons' }).click();
  await page.getByRole('radio', { name: 'router', exact: true }).check();
  await page.evaluate(() => window.dispatchEvent(new Event('finish-lookup')));
  const uri = await page.inputValue('#bookmark-icon-path');
  expect(uri).toMatch(/^data:image\/svg\+xml,/);
  await page.getByRole('button', { name: 'Save Bookmark' }).click();
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('saved-mutation')!)))
    .toMatchObject({ id: 'router', iconPath: uri, importedFavicon: false });
});

test.describe('Sync startup behavior', () => {
  test('renders cache immediately when watermark matches', async ({ page }) => {
    await setupSyncStartupScenario(page, {
      localData: [
        {
          id: 'c-local',
          name: 'Cache Local',
          order: 1,
          bookmarks: [
            { id: 'b-local', title: 'Local Bookmark', url: 'https://local.example', iconPath: null, order: 1 },
          ],
        },
      ],
      localGroups: [],
      localMeta: {
        version: 1,
        ownerId: 'u_test', // the signed-in mock user (#40)
        cachedAt: Date.now(),
        snapshotDigest: 'digest-local',
        watermarkRevision: 7,
        watermarkUpdatedAt: Date.now(),
      },
      watermarkResponse: { source: 'watermark', revision: 7, updatedAt: Date.now() },
      watermarkDelayMs: 20,
      emitLiveData: true,
      liveDelayMs: 700,
      live: {
        categories: [{ _id: 'c-live', name: 'Live Remote', order: 1 }],
        bookmarks: [{ _id: 'b-live', title: 'Remote Bookmark', url: 'https://remote.example', order: 1, categoryId: 'c-live' }],
        tabGroups: [],
      },
    });

    await page.goto('/');

    await expect(page.locator('.category-title', { hasText: 'Cache Local' })).toBeVisible({ timeout: 600 });
    await expect(page.locator('.startup-shell-group')).toHaveCount(0);

    await page.waitForTimeout(800);
    await expect(page.locator('.category-title', { hasText: 'Live Remote' })).toBeVisible();

    const measureNames = await getStartupMeasureNames(page);
    expect(measureNames).toContain('bb:start:time-to-cache-render');
  });

  test('stale local cache renders immediately, then live data replaces it', async ({ page }) => {
    await setupSyncStartupScenario(page, {
      localData: [
        {
          id: 'c-stale',
          name: 'Stale Local',
          order: 1,
          bookmarks: [
            { id: 'b-stale', title: 'Stale Bookmark', url: 'https://stale.example', iconPath: null, order: 1 },
          ],
        },
      ],
      localGroups: [],
      localMeta: {
        version: 1,
        ownerId: 'u_test', // the signed-in mock user (#40)
        cachedAt: Date.now(),
        snapshotDigest: 'digest-stale',
        watermarkRevision: 1,
      },
      watermarkResponse: { source: 'watermark', revision: 2, updatedAt: Date.now() },
      watermarkDelayMs: 30,
      emitLiveData: true,
      liveDelayMs: 450,
      live: {
        categories: [{ _id: 'c-fresh', name: 'Fresh Remote', order: 1 }],
        bookmarks: [{ _id: 'b-fresh', title: 'Fresh Bookmark', url: 'https://fresh.example', order: 1, categoryId: 'c-fresh' }],
        tabGroups: [],
      },
    });

    await page.goto('/');

    await expect(page.locator('.category-title', { hasText: 'Stale Local' })).toBeVisible({ timeout: 600 });
    await expect(page.locator('#categories-container.startup-loading')).toHaveCount(0);
    await expect(page.locator('.category-title', { hasText: 'Fresh Remote' })).toBeVisible({ timeout: 2000 });

    const measureNames = await getStartupMeasureNames(page);
    expect(measureNames).toContain('bb:start:time-to-cache-render');
  });

  test('cold sync (no local cache) shows shell then hydrates live data', async ({ page }) => {
    await setupSyncStartupScenario(page, {
      localData: null,
      localGroups: [],
      localMeta: null,
      watermarkResponse: { source: 'watermark', revision: 10, updatedAt: Date.now() },
      watermarkDelayMs: 20,
      emitLiveData: true,
      liveDelayMs: 1200,
      live: {
        categories: [{ _id: 'c-cold', name: 'Cold Sync Remote', order: 1 }],
        bookmarks: [{ _id: 'b-cold', title: 'Cold Bookmark', url: 'https://cold.example', order: 1, categoryId: 'c-cold' }],
        tabGroups: [],
      },
    });

    await page.goto('/');

    await expect(page.locator('#categories-container.startup-loading')).toBeVisible();
    await expect(page.locator('.category-title', { hasText: 'Cold Sync Remote' })).toBeVisible({ timeout: 2000 });
  });

  test('watermark timeout still shows cached snapshot immediately when present', async ({ page }) => {
    await setupSyncStartupScenario(page, {
      localData: [
        {
          id: 'c-timeout',
          name: 'Timeout Local',
          order: 1,
          bookmarks: [
            { id: 'b-timeout', title: 'Timeout Bookmark', url: 'https://timeout.example', iconPath: null, order: 1 },
          ],
        },
      ],
      localGroups: [],
      localMeta: {
        version: 1,
        ownerId: 'u_test', // the signed-in mock user (#40)
        cachedAt: Date.now(),
        snapshotDigest: 'digest-timeout',
        watermarkRevision: 3,
      },
      watermarkResponse: { source: 'watermark', revision: 3, updatedAt: Date.now() },
      watermarkDelayMs: 2000,
      emitLiveData: false,
      liveDelayMs: 0,
      live: { categories: [], bookmarks: [], tabGroups: [] },
    });

    await page.goto('/');

    await expect(page.locator('.category-title', { hasText: 'Timeout Local' })).toBeVisible({ timeout: 600 });
    await expect(page.locator('#categories-container.startup-loading')).toHaveCount(0);
    await expect(page.locator('.startup-shell-group')).toHaveCount(0);
  });
});

test('moving a local library to sync keeps its tab groups and order', async ({ page }) => {
  const localData = [
    { id: 'c-work', name: 'Work', order: 1, bookmarks: [{ id: 'b-work', title: 'Work link', url: 'https://work.example/', iconPath: null }] },
    { id: 'c-music', name: 'Music', order: 2, groupId: 'g-media', bookmarks: [] },
    { id: 'c-video', name: 'Video', order: 1, groupId: 'g-media', bookmarks: [] },
    { id: 'c-reading', name: 'Reading', order: 3, bookmarks: [] },
  ];
  await setupSyncStartupScenario(page, {
    localData: null, localGroups: [],
    localMeta: null, watermarkResponse: null, watermarkDelayMs: 0,
    emitLiveData: true, liveDelayMs: 0, live: { categories: [], tabGroups: [], bookmarks: [] },
  });
  // The local library was set aside when this browser moved to sync (#40).
  await page.addInitScript((categories) => {
    localStorage.setItem('speedDialLocalLibrary', JSON.stringify({
      version: 1, categories, tabGroups: [{ id: 'g-media', name: 'Media', order: 2 }], savedAt: 1,
    }));
  }, localData);
  await page.addInitScript(() => {
    const calls: unknown[] = [];
    (window as unknown as { migrationCalls: unknown[] }).migrationCalls = calls;
    const client = (window as unknown as { __BB_MOCK_CONVEX_CLIENT__: { mutation: (ref: unknown, args: unknown) => Promise<null> } }).__BB_MOCK_CONVEX_CLIENT__;
    client.mutation = async (_ref, args) => {
      if (args && typeof args === 'object' && 'data' in args) calls.push(args);
      return null;
    };
  });
  await page.goto('/');
  await expect(page.locator('#confirm-modal')).toContainText('Save your 1 local bookmark to your account');
  await page.click('#confirm-modal-ok');
  await expect.poll(() => page.evaluate(() => (window as unknown as { migrationCalls: unknown[] }).migrationCalls.length)).toBe(1);
  const args = await page.evaluate(() => (window as unknown as { migrationCalls: Array<{ data: Array<{ name: string; group?: number }>; tabGroups?: Array<{ name: string }> }> }).migrationCalls[0]);
  expect(args.tabGroups).toEqual([{ name: 'Media' }]);
  expect(args.data.map((c) => [c.name, c.group ?? null])).toEqual([['Work', null], ['Video', 0], ['Music', 0], ['Reading', null]]);
});
