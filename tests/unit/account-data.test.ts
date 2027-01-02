import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getFunctionName } from 'convex/server';

// Subscriptions are captured by function name so tests can push server data.
const subscriptions = vi.hoisted(() => new Map<string, (result: unknown) => void>());
const client = vi.hoisted(() => ({
  onUpdate: vi.fn(),
  mutation: vi.fn(async () => undefined),
}));
vi.mock('../../src/data/convex-client', () => ({ getConvexClient: () => client, stopConvexAuth: () => {} }));

const dialogs = vi.hoisted(() => ({ styledConfirm: vi.fn(), styledAlert: vi.fn(async () => undefined) }));
vi.mock('../../src/components/modals/confirm-modal', () => dialogs);

class LocalStorageMock implements Storage {
  private store = new Map<string, string>();
  get length(): number { return this.store.size; }
  clear(): void { this.store.clear(); }
  getItem(key: string): string | null { return this.store.has(key) ? this.store.get(key)! : null; }
  key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
  removeItem(key: string): void { this.store.delete(key); }
  setItem(key: string, value: string): void { this.store.set(key, value); }
}

const LOCAL_LIBRARY = [
  { id: 'c-local', name: 'My local stuff', order: 1, bookmarks: [{ id: 'b-local', title: 'Local only', url: 'https://local.example/', iconPath: null }] },
];
const ACCOUNT_CACHE = [
  { id: 'server-cat', name: 'Account A library', order: 1, bookmarks: [{ id: 'server-bk', title: 'Private link', url: 'https://private.example/', iconPath: null }] },
];

async function loadStore() {
  vi.resetModules();
  const store = await import('../../src/data/store');
  const { api } = await import('../../convex/_generated/api');
  return { store, api };
}

/** Push one round of server data through the mocked subscriptions. */
async function serve(api: Awaited<ReturnType<typeof loadStore>>['api'], data: { categories: unknown[]; bookmarks: unknown[] }) {
  const push = (ref: unknown, value: unknown) => subscriptions.get(getFunctionName(ref as never))?.(value);
  push(api.categories.list, data.categories);
  push(api.tabGroups.list, []);
  push(api.bookmarks.listAll, data.bookmarks);
  await Promise.resolve();
  await Promise.resolve();
}

const storedTitles = () => (JSON.parse(localStorage.getItem('speedDialData') || '[]') as typeof LOCAL_LIBRARY)
  .flatMap((category) => category.bookmarks.map((bookmark) => bookmark.title));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', new LocalStorageMock());
  subscriptions.clear();
  client.onUpdate.mockReset();
  client.onUpdate.mockImplementation((query: unknown, _args: unknown, callback: (result: unknown) => void) => {
    subscriptions.set(getFunctionName(query as never), callback);
    return () => {};
  });
  client.mutation.mockClear();
  dialogs.styledConfirm.mockReset();
  dialogs.styledAlert.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('signing in from local mode (#42)', () => {
  async function signInWithLocalLibrary(serverHasData: boolean) {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify(LOCAL_LIBRARY));
    const { store, api } = await loadStore();
    await store.initializeData();
    store.setAsideLocalLibrary();
    localStorage.setItem('appMode', 'sync');
    store.setCacheOwner('user_a');
    store.activateConvex();
    await serve(api, serverHasData
      ? { categories: [{ _id: 'srv-c', name: 'Account stuff', order: 1 }], bookmarks: [{ _id: 'srv-b', categoryId: 'srv-c', title: 'Account link', url: 'https://account.example/', order: 1 }] }
      : { categories: [], bookmarks: [] });
    await vi.advanceTimersByTimeAsync(200);
    return { store, api };
  }

  it('keeps the local library when the account already has data and the user keeps them separate', async () => {
    dialogs.styledConfirm.mockResolvedValue(false);
    const { store } = await signInWithLocalLibrary(true);

    expect(dialogs.styledConfirm).toHaveBeenCalledTimes(1);
    expect(dialogs.styledConfirm.mock.calls[0][0]).toMatch(/already has bookmarks/);
    // The screen and the cache show the account; nothing was uploaded.
    expect(store.getCategories().map((category) => category.name)).toEqual(['Account stuff']);
    expect(storedTitles()).toEqual(['Account link']);
    expect(client.mutation).not.toHaveBeenCalled();

    // The local library is still on the device and comes back in local mode.
    localStorage.setItem('appMode', 'local');
    store.restoreLocalLibrary();
    expect(store.getCategories().map((category) => category.name)).toEqual(['My local stuff']);
    expect(storedTitles()).toEqual(['Local only']);
    expect(localStorage.getItem('speedDialLocalLibrary')).toBeNull();
  });

  it('adds the local bookmarks to a non-empty account when the user agrees', async () => {
    dialogs.styledConfirm.mockResolvedValue(true);
    await signInWithLocalLibrary(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(client.mutation).toHaveBeenCalledTimes(1);
    const [, args] = client.mutation.mock.calls[0] as unknown as [unknown, { replace: boolean; data: { name: string }[] }];
    expect(args.replace).toBe(false);
    expect(args.data.map((category) => category.name)).toEqual(['My local stuff']);
    expect(localStorage.getItem('speedDialLocalLibrary')).toBeNull();
  });

  it('offers to save the local bookmarks into an empty account', async () => {
    dialogs.styledConfirm.mockResolvedValue(null);
    await signInWithLocalLibrary(false);
    expect(dialogs.styledConfirm.mock.calls[0][0]).toMatch(/Save your 1 local bookmark to your account/);
    // Dismissing keeps the offer for next time.
    expect(JSON.parse(localStorage.getItem('speedDialLocalLibrary')!).keptSeparate).not.toBe(true);
  });
});

describe('cached account data (#40)', () => {
  it('never offers a sync cache for migration, even when the account is empty', async () => {
    dialogs.styledConfirm.mockResolvedValue(false);
    localStorage.setItem('appMode', 'sync');
    localStorage.setItem('speedDialData', JSON.stringify(ACCOUNT_CACHE));
    const { store, api } = await loadStore();
    await store.initializeData();
    store.setCacheOwner('user_b');
    store.activateConvex();
    await serve(api, { categories: [], bookmarks: [] });
    await vi.advanceTimersByTimeAsync(200);
    expect(dialogs.styledConfirm).toHaveBeenCalledTimes(1);
    expect(dialogs.styledConfirm.mock.calls[0][0]).toMatch(/sample bookmarks/);
    expect(client.mutation).not.toHaveBeenCalled();
    expect(store.getCategories()).toEqual([]);
  });

  it('tags the cache with its owner and drops it when another account signs in', async () => {
    localStorage.setItem('appMode', 'sync');
    const { store, api } = await loadStore();
    await store.initializeData();
    store.setCacheOwner('user_a');
    store.activateConvex();
    await serve(api, {
      categories: [{ _id: 'srv-c', name: 'Account A library', order: 1 }],
      bookmarks: [{ _id: 'srv-b', categoryId: 'srv-c', title: 'Private link', url: 'https://private.example/', order: 1 }],
    });
    await vi.advanceTimersByTimeAsync(200);
    expect(JSON.parse(localStorage.getItem('speedDialSnapshotMeta')!).ownerId).toBe('user_a');

    // Next page load, a different person signs in on the same browser.
    const reloaded = (await loadStore()).store;
    await reloaded.initializeData();
    expect(reloaded.getSyncCacheOwner()).toBe('user_a');
    reloaded.setCacheOwner('user_a');
    expect(storedTitles()).toEqual(['Private link']);
    reloaded.setCacheOwner('user_b');
    expect(storedTitles()).toEqual([]);
    expect(reloaded.getCategories()).toEqual([]);
    expect(localStorage.getItem('speedDialSnapshotMeta')).toBeNull();
  });

  it('sign-out clears the cached account library but keeps a set-aside local library', async () => {
    localStorage.setItem('appMode', 'sync');
    localStorage.setItem('speedDialData', JSON.stringify(ACCOUNT_CACHE));
    localStorage.setItem('speedDialSnapshotMeta', JSON.stringify({ version: 1, cachedAt: 1, snapshotDigest: 'x', ownerId: 'user_a' }));
    localStorage.setItem('speedDialLocalLibrary', JSON.stringify({ version: 1, categories: LOCAL_LIBRARY, tabGroups: [], savedAt: 1, keptSeparate: true }));
    const { store } = await loadStore();
    await store.initializeData();
    store.clearSyncCache();
    expect(localStorage.getItem('speedDialData')).toBeNull();
    expect(localStorage.getItem('speedDialSnapshotMeta')).toBeNull();
    expect(store.getCategories()).toEqual([]);
    expect(localStorage.getItem('speedDialLocalLibrary')).not.toBeNull();
  });

  it('"Use locally instead" never adopts an account cache', async () => {
    localStorage.setItem('appMode', 'sync');
    localStorage.setItem('speedDialData', JSON.stringify(ACCOUNT_CACHE));
    localStorage.setItem('speedDialSnapshotMeta', JSON.stringify({ version: 1, cachedAt: 1, snapshotDigest: 'x', ownerId: 'user_a' }));
    const { store } = await loadStore();
    await store.initializeData();
    localStorage.setItem('appMode', 'local');
    store.restoreLocalLibrary();
    expect(store.getCategories()).toEqual([]);
    expect(localStorage.getItem('speedDialData')).toBeNull();
  });
});

describe('loading a sync cache', () => {
  it('keeps the cache out of memory until the owner is confirmed', async () => {
    localStorage.setItem('appMode', 'sync');
    localStorage.setItem('speedDialData', JSON.stringify(ACCOUNT_CACHE));
    localStorage.setItem('speedDialSnapshotMeta', JSON.stringify({ version: 1, cachedAt: 1, snapshotDigest: 'x', ownerId: 'user_a' }));
    const { store } = await loadStore();
    await store.initializeData();
    expect(store.getCategories()).toEqual([]);
    store.setCacheOwner('user_a');
    expect(store.getCategories().map((category) => category.name)).toEqual(['Account A library']);
  });

  it('never loads it when another tab switched the browser to local mode', async () => {
    localStorage.setItem('appMode', 'sync');
    localStorage.setItem('speedDialData', JSON.stringify(ACCOUNT_CACHE));
    const { store } = await loadStore();
    await store.initializeData();
    localStorage.setItem('appMode', 'local');
    store.setCacheOwner('user_a');
    expect(store.getCategories()).toEqual([]);
  });
});

describe('several tabs sharing storage', () => {
  it('judges cache ownership on what is stored when the owner is confirmed', async () => {
    localStorage.setItem('appMode', 'sync');
    localStorage.setItem('speedDialData', JSON.stringify(ACCOUNT_CACHE));
    localStorage.setItem('speedDialSnapshotMeta', JSON.stringify({ version: 1, cachedAt: 1, snapshotDigest: 'x', ownerId: 'user_a' }));
    const { store } = await loadStore();
    await store.initializeData();
    // Meanwhile another tab signs in as B and stores B's library.
    localStorage.setItem('speedDialData', JSON.stringify([{ id: 'b', name: 'B library', bookmarks: [] }]));
    localStorage.setItem('speedDialSnapshotMeta', JSON.stringify({ version: 1, cachedAt: 2, snapshotDigest: 'y', ownerId: 'user_b' }));
    store.setCacheOwner('user_a');
    expect(store.getCategories()).toEqual([]);
    expect(localStorage.getItem('speedDialData')).toBeNull();
  });

  it('never writes an account cache once another tab switched to local mode', async () => {
    localStorage.setItem('appMode', 'sync');
    const { store, api } = await loadStore();
    await store.initializeData();
    store.setCacheOwner('user_a');
    store.activateConvex();
    // Another tab picks "Use locally instead" and restores its library.
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify(LOCAL_LIBRARY));
    await serve(api, {
      categories: [{ _id: 'srv-c', name: 'Account', order: 1 }],
      bookmarks: [{ _id: 'srv-b', categoryId: 'srv-c', title: 'Account link', url: 'https://account.example/', order: 1 }],
    });
    await vi.advanceTimersByTimeAsync(200);
    expect(storedTitles()).toEqual(['Local only']);
  });

  it('stopping a session cancels its queued cache write', async () => {
    localStorage.setItem('appMode', 'sync');
    const { store, api } = await loadStore();
    await store.initializeData();
    store.setCacheOwner('user_a');
    store.activateConvex();
    await serve(api, {
      categories: [{ _id: 'srv-c', name: 'Account', order: 1 }],
      bookmarks: [{ _id: 'srv-b', categoryId: 'srv-c', title: 'Account link', url: 'https://account.example/', order: 1 }],
    });
    store.deactivateConvex();
    await vi.advanceTimersByTimeAsync(200);
    expect(localStorage.getItem('speedDialData')).toBeNull();
  });
});

describe('edits while sign-in is open (#40)', () => {
  it('abandoning sign-in brings back the local library with the edits made meanwhile', async () => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify(LOCAL_LIBRARY));
    const { store } = await loadStore();
    await store.initializeData();
    store.setAsideLocalLibrary();
    localStorage.setItem('appMode', 'sync');
    store.setLocalHandOff(true);
    await store.createBookmark('c-local', 'Added during sign in', 'https://added.example/', null);
    store.setLocalHandOff(false);

    // "Use locally instead": back to local mode from the set-aside copy.
    localStorage.setItem('appMode', 'local');
    store.restoreLocalLibrary();
    expect(storedTitles()).toEqual(['Local only', 'Added during sign in']);
    expect(store.getCategories()[0].bookmarks.map((b) => b.title)).toEqual(['Local only', 'Added during sign in']);
  });

  it('without the hand-off, the set-aside copy is left alone', async () => {
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify(LOCAL_LIBRARY));
    const { store } = await loadStore();
    await store.initializeData();
    store.setAsideLocalLibrary();
    await store.createBookmark('c-local', 'Later', 'https://later.example/', null);
    const aside = JSON.parse(localStorage.getItem('speedDialLocalLibrary')!);
    expect(aside.categories[0].bookmarks.map((b: { title: string }) => b.title)).toEqual(['Local only']);
  });
});
