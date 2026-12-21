import { afterEach, describe, expect, it, vi } from 'vitest';
import { getUserCounts, recordLocalUser } from '../../convex/stats';
import { LOCAL_USER_COUNTED_KEY, shouldCountLocalUser } from '../../src/data/local-usage-counter';

const run = <A>(fn: unknown, ctx: unknown, args: A) =>
  (fn as { _handler(c: unknown, a: A): Promise<unknown> })._handler(ctx, args);

class LocalStorageMock implements Storage {
  private store = new Map<string, string>();
  failOnKey: string | null = null;
  get length(): number { return this.store.size; }
  clear(): void { this.store.clear(); }
  getItem(key: string): string | null { return this.store.has(key) ? this.store.get(key)! : null; }
  key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
  removeItem(key: string): void { this.store.delete(key); }
  setItem(key: string, value: string): void {
    if (this.failOnKey === key) throw new DOMException('QuotaExceededError');
    this.store.set(key, value);
  }
}

describe('convex/stats handlers', () => {
  it('inserts count 1 when local_users row does not exist yet', async () => {
    const first = vi.fn(async () => null);
    const insert = vi.fn(async () => 'id-1');
    const patch = vi.fn();
    const withIndex = vi.fn((name: string, build: (q: { eq(field: string, value: string): unknown }) => unknown) => {
      expect(name).toBe('by_key');
      build({ eq: (field, value) => { expect(field).toBe('key'); expect(value).toBe('local_users'); return {}; } });
      return { first };
    });
    const ctx = { db: { query: () => ({ withIndex }), insert, patch } };

    await run(recordLocalUser, ctx, {});

    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith('usageCounters', { key: 'local_users', count: 1 });
    expect(patch).not.toHaveBeenCalled();
  });

  it('increments existing local_users count without adding extra fields', async () => {
    const first = vi.fn(async () => ({ _id: 'row-1', key: 'local_users', count: 41 }));
    const insert = vi.fn();
    const patch = vi.fn(async () => undefined);
    const ctx = { db: { query: () => ({ withIndex: () => ({ first }) }), insert, patch } };

    await run(recordLocalUser, ctx, {});

    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenCalledWith('row-1', { count: 42 });
    expect(insert).not.toHaveBeenCalled();
  });

  it('returns zero counts when usageCounters and userPreferences are empty', async () => {
    const ctx = {
      db: {
        query: (table: string) => {
          if (table === 'usageCounters') return { withIndex: () => ({ first: async () => null }) };
          if (table === 'userPreferences') return { collect: async () => [] };
          throw new Error(`Unexpected table: ${table}`);
        },
      },
    };

    expect(await run(getUserCounts, ctx, {})).toEqual({
      localUsers: 0,
      syncedUsers: 0,
      totalUsers: 0,
    });
  });

  it('returns local, synced, and combined totals when populated', async () => {
    const ctx = {
      db: {
        query: (table: string) => {
          if (table === 'usageCounters') {
            return { withIndex: () => ({ first: async () => ({ _id: 'row-1', key: 'local_users', count: 17 }) }) };
          }
          if (table === 'userPreferences') {
            return { collect: async () => [{ _id: 'u1' }, { _id: 'u2' }, { _id: 'u3' }] };
          }
          throw new Error(`Unexpected table: ${table}`);
        },
      },
    };

    expect(await run(getUserCounts, ctx, {})).toEqual({
      localUsers: 17,
      syncedUsers: 3,
      totalUsers: 20,
    });
  });
});

describe('local-usage-counter client logic', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.doUnmock('convex/browser');
  });

  it('allows only production hosts in local mode when uncounted and Convex URL is set', () => {
    const base = {
      hostname: 'www.brutebookmarks.com',
      convexUrl: 'https://fixture.convex.cloud',
      appMode: 'local' as const,
      alreadyCounted: false,
    };

    expect(shouldCountLocalUser(base)).toBe(true);
    expect(shouldCountLocalUser({ ...base, hostname: 'brutebookmarks.com' })).toBe(true);
    expect(shouldCountLocalUser({ ...base, hostname: 'localhost' })).toBe(false);
    expect(shouldCountLocalUser({ ...base, hostname: '127.0.0.1' })).toBe(false);
    expect(shouldCountLocalUser({ ...base, hostname: 'preview.vercel.app' })).toBe(false);
    expect(shouldCountLocalUser({ ...base, hostname: undefined })).toBe(false);
    expect(shouldCountLocalUser({ ...base, convexUrl: '' })).toBe(false);
    expect(shouldCountLocalUser({ ...base, appMode: 'sync' })).toBe(false);
    expect(shouldCountLocalUser({ ...base, appMode: null })).toBe(false);
    expect(shouldCountLocalUser({ ...base, alreadyCounted: true })).toBe(false);
  });

  it('does not call Convex from maybeCountLocalUser on non-production hosts, missing URL, sync mode, or when counted', async () => {
    vi.resetModules();
    const mutation = vi.fn();
    vi.doMock('convex/browser', () => ({ ConvexHttpClient: class { mutation = mutation; } }));
    const { maybeCountLocalUser } = await import('../../src/data/local-usage-counter');

    const cases = [
      { host: 'localhost', url: 'https://fixture.convex.cloud', mode: 'local', counted: false },
      { host: '127.0.0.1', url: 'https://fixture.convex.cloud', mode: 'local', counted: false },
      { host: undefined, url: 'https://fixture.convex.cloud', mode: 'local', counted: false },
      { host: 'www.brutebookmarks.com', url: '', mode: 'local', counted: false },
      { host: 'www.brutebookmarks.com', url: 'https://fixture.convex.cloud', mode: 'sync', counted: false },
      { host: 'www.brutebookmarks.com', url: 'https://fixture.convex.cloud', mode: 'local', counted: true },
    ];

    for (const c of cases) {
      const storage = new LocalStorageMock();
      storage.setItem('appMode', c.mode);
      if (c.counted) storage.setItem(LOCAL_USER_COUNTED_KEY, '1');
      vi.stubGlobal('localStorage', storage);
      vi.stubGlobal('location', c.host ? { hostname: c.host } : undefined);
      vi.stubEnv('VITE_CONVEX_URL', c.url);
      await maybeCountLocalUser();
    }

    expect(mutation).not.toHaveBeenCalled();
  });

  it('sets bb_local_counted flag-first and prevents rapid duplicate calls in the same tab', async () => {
    vi.resetModules();
    let resolveMutation!: () => void;
    const mutation = vi.fn(() => new Promise<void>((resolve) => { resolveMutation = resolve; }));
    vi.doMock('convex/browser', () => ({ ConvexHttpClient: class { mutation = mutation; } }));
    vi.stubEnv('VITE_CONVEX_URL', 'https://fixture.convex.cloud');
    const storage = new LocalStorageMock();
    storage.setItem('appMode', 'local');
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('location', { hostname: 'www.brutebookmarks.com' });

    const { maybeCountLocalUser } = await import('../../src/data/local-usage-counter');

    const first = maybeCountLocalUser();
    expect(storage.getItem(LOCAL_USER_COUNTED_KEY)).toBe('1');
    const second = maybeCountLocalUser();

    resolveMutation();
    await Promise.all([first, second]);

    expect(mutation).toHaveBeenCalledTimes(1);
    expect(storage.getItem(LOCAL_USER_COUNTED_KEY)).toBe('1');
  });

  it('clears the flag on network failure without throwing and retries on a later save', async () => {
    vi.resetModules();
    const mutation = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined);
    vi.doMock('convex/browser', () => ({ ConvexHttpClient: class { mutation = mutation; } }));
    vi.stubEnv('VITE_CONVEX_URL', 'https://fixture.convex.cloud');
    const storage = new LocalStorageMock();
    storage.setItem('appMode', 'local');
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('location', { hostname: 'www.brutebookmarks.com' });

    const { maybeCountLocalUser } = await import('../../src/data/local-usage-counter');

    await expect(maybeCountLocalUser()).resolves.toBeUndefined();
    expect(storage.getItem(LOCAL_USER_COUNTED_KEY)).toBeNull();

    await expect(maybeCountLocalUser()).resolves.toBeUndefined();
    expect(mutation).toHaveBeenCalledTimes(2);
    expect(storage.getItem(LOCAL_USER_COUNTED_KEY)).toBe('1');
  });

  it('swallows localStorage errors cleanly in restricted environments', async () => {
    vi.resetModules();
    const mutation = vi.fn();
    vi.doMock('convex/browser', () => ({ ConvexHttpClient: class { mutation = mutation; } }));
    vi.stubEnv('VITE_CONVEX_URL', 'https://fixture.convex.cloud');
    vi.stubGlobal('location', { hostname: 'www.brutebookmarks.com' });
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError'); },
      setItem: () => { throw new Error('SecurityError'); },
      removeItem: () => { throw new Error('SecurityError'); },
    });

    const { maybeCountLocalUser } = await import('../../src/data/local-usage-counter');

    await expect(maybeCountLocalUser()).resolves.toBeUndefined();
    expect(mutation).not.toHaveBeenCalled();
  });
});

describe('store local persistence hooks', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock('../../src/data/local-usage-counter');
  });

  async function setupStore(initialCategories?: unknown[]) {
    vi.resetModules();
    const maybeCountLocalUser = vi.fn(async () => undefined);
    vi.doMock('../../src/data/local-usage-counter', () => ({ maybeCountLocalUser }));

    const storage = new LocalStorageMock();
    storage.setItem('appMode', 'local');
    if (initialCategories !== undefined) {
      storage.setItem('speedDialData', JSON.stringify(initialCategories));
    }
    vi.stubGlobal('localStorage', storage);

    const store = await import('../../src/data/store');
    store.setRenderCallback(() => {});
    return { store, storage, maybeCountLocalUser };
  }

  it('does not trigger on seedLocalDefaults or initializeData', async () => {
    const { store, maybeCountLocalUser } = await setupStore();

    store.seedLocalDefaults();
    await store.initializeData();

    expect(maybeCountLocalUser).not.toHaveBeenCalled();
  });

  it('triggers on saveData after success and skips when persistence fails', async () => {
    const { store, storage, maybeCountLocalUser } = await setupStore([
      { id: 'c1', name: 'Work', order: 1, bookmarks: [] },
    ]);
    await store.initializeData();

    await store.createBookmark('c1', 'Example', 'https://example.com/', null);
    expect(maybeCountLocalUser).toHaveBeenCalledTimes(1);

    storage.failOnKey = 'speedDialData';
    await expect(store.createBookmark('c1', 'Fail', 'https://fail.example/', null)).rejects.toThrow();
    expect(maybeCountLocalUser).toHaveBeenCalledTimes(1);
  });

  it('triggers on local batched bulk edits and skips when persistence fails', async () => {
    const { store, storage, maybeCountLocalUser } = await setupStore([
      {
        id: 'c1',
        name: 'Work',
        order: 1,
        bookmarks: [{ id: 'b1', title: 'Old', url: 'https://example.com/', iconPath: null }],
      },
    ]);
    await store.initializeData();

    await store.runBulkChanges(async () => {
      await store.updateBookmark('b1', 'New', 'https://example.com/', null);
    });
    expect(maybeCountLocalUser).toHaveBeenCalledTimes(1);

    storage.failOnKey = 'speedDialData';
    await expect(store.runBulkChanges(async () => {
      await store.updateBookmark('b1', 'Broken', 'https://example.com/', null);
    })).rejects.toThrow();
    expect(maybeCountLocalUser).toHaveBeenCalledTimes(1);
  });

  it('triggers on local importBulk and skips when persistence fails', async () => {
    const { store, storage, maybeCountLocalUser } = await setupStore([]);
    await store.initializeData();

    await store.importBulk([
      {
        id: 'imp-1',
        name: 'Imported',
        order: 1,
        bookmarks: [{ id: 'ib-1', title: 'Site', url: 'https://site.example/', iconPath: null }],
      },
    ], false);
    expect(maybeCountLocalUser).toHaveBeenCalledTimes(1);

    storage.failOnKey = 'speedDialData';
    await expect(store.importBulk([
      {
        id: 'imp-2',
        name: 'More',
        order: 2,
        bookmarks: [{ id: 'ib-2', title: 'Two', url: 'https://two.example/', iconPath: null }],
      },
    ], false)).rejects.toThrow();
    expect(maybeCountLocalUser).toHaveBeenCalledTimes(1);
  });

  it('preserves bb_local_counted across eraseAllData', async () => {
    const { store, storage } = await setupStore([
      { id: 'c1', name: 'Work', order: 1, bookmarks: [] },
    ]);
    storage.setItem(LOCAL_USER_COUNTED_KEY, '1');
    await store.initializeData();

    await store.eraseAllData();
    expect(storage.getItem(LOCAL_USER_COUNTED_KEY)).toBe('1');
  });
});
