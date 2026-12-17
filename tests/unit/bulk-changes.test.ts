import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class LocalStorageMock implements Storage {
  private store = new Map<string, string>();
  writes = 0;
  get length(): number { return this.store.size; }
  clear(): void { this.store.clear(); }
  getItem(key: string): string | null { return this.store.has(key) ? this.store.get(key)! : null; }
  key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
  removeItem(key: string): void { this.store.delete(key); }
  setItem(key: string, value: string): void {
    if (key === 'speedDialData') this.writes++;
    this.store.set(key, value);
  }
}

const bookmarks = Array.from({ length: 40 }, (_, i) => ({
  id: `b${i}`, title: `Title ${i} - Site`, url: `https://site${i}.example/`, iconPath: null,
}));

async function setup() {
  vi.resetModules();
  const storage = new LocalStorageMock();
  vi.stubGlobal('localStorage', storage);
  storage.setItem('appMode', 'local');
  storage.setItem('speedDialData', JSON.stringify([{ id: 'c1', name: 'Reading', order: 1, bookmarks }]));
  const store = await import('../../src/data/store');
  const undo = await import('../../src/features/undo');
  await store.initializeData();
  const render = vi.fn();
  store.setRenderCallback(render);
  storage.writes = 0;
  return { store, undo, storage, render };
}

const titles = (store: Awaited<ReturnType<typeof setup>>['store']) =>
  store.getCategories()[0].bookmarks.map((b) => b.title);

describe('bulk local changes (#59)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('saves and re-renders once for many edits, and undoes them in one step', async () => {
    const { store, undo, storage, render } = await setup();
    const before = titles(store);

    await store.runBulkChanges(async () => {
      for (const bk of store.getCategories()[0].bookmarks) {
        await store.updateBookmark(bk.id, bk.title.split(' - ')[0], bk.url, bk.iconPath);
      }
    });

    expect(storage.writes).toBe(1);
    expect(render).toHaveBeenCalledTimes(1);
    expect(titles(store)).toEqual(before.map((t) => t.split(' - ')[0]));
    expect(JSON.parse(storage.getItem('speedDialData')!)[0].bookmarks[39].title).toBe('Title 39');

    storage.writes = 0;
    render.mockClear();
    await undo.undo();
    expect(titles(store)).toEqual(before);
    expect(storage.writes).toBe(1);
    expect(render).toHaveBeenCalledTimes(1);

    await undo.redo();
    expect(titles(store)[0]).toBe('Title 0');
  });

  it('still saves what changed when the batch fails part-way', async () => {
    const { store, storage } = await setup();
    await expect(store.runBulkChanges(async () => {
      await store.updateBookmark('b0', 'Renamed', 'https://site0.example/', null);
      throw new Error('stopped');
    })).rejects.toThrow('stopped');
    expect(storage.writes).toBe(1);
    expect(JSON.parse(storage.getItem('speedDialData')!)[0].bookmarks[0].title).toBe('Renamed');
  });

  it('keeps single edits outside a batch saving straight away', async () => {
    const { store, storage, render } = await setup();
    await store.updateBookmark('b1', 'One', 'https://site1.example/', null);
    expect(storage.writes).toBe(1);
    expect(render).toHaveBeenCalledTimes(1);
  });
  it('batches favicon replacements, and undoes and redoes them in one step', async () => {
    const { store, undo, storage, render } = await setup();
    const icon = (i: number) => `https://icons.example/${i}.png`;

    await store.runBulkChanges(async () => {
      for (const bk of store.getCategories()[0].bookmarks.slice(0, 10)) {
        expect(await store.replaceBookmarkIcon(bk, icon(Number(bk.id.slice(1))))).toBe(true);
      }
    });
    expect(storage.writes).toBe(1);
    expect(render).toHaveBeenCalledTimes(1);
    const stored = () => JSON.parse(storage.getItem('speedDialData')!)[0].bookmarks;
    expect(stored()[9].iconPath).toBe(icon(9));
    expect(stored()[10].iconPath).toBeNull();

    storage.writes = 0;
    await undo.undo();
    expect(stored()[0].iconPath).toBeNull();
    expect(stored()[9].iconPath).toBeNull();
    expect(storage.writes).toBe(1);

    await undo.redo();
    expect(stored()[9].iconPath).toBe(icon(9));
  });

  const otherTab = (storage: LocalStorageMock, change: (cats: Array<{ bookmarks: Array<Record<string, unknown>> }>) => void) => {
    const cats = JSON.parse(storage.getItem('speedDialData')!);
    change(cats);
    storage.setItem('speedDialData', JSON.stringify(cats));
  };

  it('keeps what another tab saved during the batch and still applies the batch', async () => {
    const { store, storage } = await setup();
    const skipped = await store.runBulkChanges(async () => {
      const [first, second] = store.getCategories()[0].bookmarks;
      expect(await store.replaceBookmarkIcon(first, 'https://icons.example/a.png')).toBe(true);
      otherTab(storage, (cats) => cats[0].bookmarks.push({ id: 'new', title: 'Added elsewhere', url: 'https://new.example/', iconPath: null }));
      expect(await store.replaceBookmarkIcon(second, 'https://icons.example/b.png')).toBe(true);
    });
    expect(skipped).toBe(0);
    const stored = JSON.parse(storage.getItem('speedDialData')!)[0].bookmarks;
    expect(stored.map((b: { id: string }) => b.id)).toContain('new');
    expect(stored[0].iconPath).toBe('https://icons.example/a.png');
    expect(stored[1].iconPath).toBe('https://icons.example/b.png');
    expect(store.getCategories()[0].bookmarks.map((b) => b.id)).toContain('new');
  });

  it('leaves a bookmark another tab changed meanwhile, and keeps no undo step', async () => {
    const { store, undo, storage } = await setup();
    const skipped = await store.runBulkChanges(async () => {
      await store.updateBookmark('b0', 'Mine', 'https://site0.example/', null);
      otherTab(storage, (cats) => { cats[0].bookmarks[0].title = 'Theirs'; });
      await store.updateBookmark('b1', 'Also mine', 'https://site1.example/', null);
    });
    expect(skipped).toBe(1);
    const stored = JSON.parse(storage.getItem('speedDialData')!)[0].bookmarks;
    expect(stored[0].title).toBe('Theirs');
    expect(stored[1].title).toBe('Also mine');
    const saved = storage.getItem('speedDialData');
    await undo.undo();
    expect(storage.getItem('speedDialData')).toBe(saved);
  });

  it('never overwrites tab groups another tab saved during the batch', async () => {
    const { store, storage } = await setup();
    await store.runBulkChanges(async () => {
      await store.updateBookmark('b0', 'Mine', 'https://site0.example/', null);
      storage.setItem('speedDialTabGroups', JSON.stringify([{ id: 'g1', name: 'Renamed elsewhere', order: 5 }]));
    });
    expect(JSON.parse(storage.getItem('speedDialTabGroups')!)[0].name).toBe('Renamed elsewhere');
  });

  it('undo of a bulk run leaves bookmarks another tab changed since', async () => {
    const { store, undo, storage } = await setup();
    await store.runBulkChanges(async () => {
      await store.updateBookmark('b0', 'Mine', 'https://site0.example/', null);
      await store.updateBookmark('b1', 'Also mine', 'https://site1.example/', null);
    });
    otherTab(storage, (cats) => { cats[0].bookmarks[0].url = 'https://moved.example/'; });
    await undo.undo();
    const stored = JSON.parse(storage.getItem('speedDialData')!)[0].bookmarks;
    expect(stored[0].url).toBe('https://moved.example/');
    expect(stored[0].title).toBe('Mine');
    expect(stored[1].title).toBe('Title 1 - Site');

    // The replay skipped an edit, so it is not kept for redo.
    const afterUndo = storage.getItem('speedDialData');
    await undo.redo();
    expect(storage.getItem('speedDialData')).toBe(afterUndo);
  });

  it('stops before writing a pending change when another tab saved meanwhile', async () => {
    const { store, storage } = await setup();
    await store.reorderCategory('c1', 5); // leaves a deferred local save pending
    otherTab(storage, (cats) => { cats[0].bookmarks[0].title = 'Theirs'; });
    const fromOtherTab = storage.getItem('speedDialData');
    const run = vi.fn();
    await expect(store.runBulkChanges(async () => run())).rejects.toBeInstanceOf(store.BulkStoppedError);
    expect(run).not.toHaveBeenCalled();
    expect(storage.getItem('speedDialData')).toBe(fromOtherTab);
    // The stale pending save is dropped: it never fires, and this tab shows
    // what the other tab saved.
    await vi.advanceTimersByTimeAsync(500);
    store.flushDeferredLocalPersistence();
    expect(storage.getItem('speedDialData')).toBe(fromOtherTab);
    expect(store.getCategories()[0].bookmarks[0].title).toBe('Theirs');
  });

  it('stops too when another tab changed only the tab groups', async () => {
    const { store, storage } = await setup();
    await store.reorderCategory('c1', 5);
    storage.setItem('speedDialTabGroups', JSON.stringify([{ id: 'g1', name: 'Renamed elsewhere', order: 5 }]));
    await expect(store.runBulkChanges(async () => {})).rejects.toBeInstanceOf(store.BulkStoppedError);
    await vi.advanceTimersByTimeAsync(500);
    expect(JSON.parse(storage.getItem('speedDialTabGroups')!)[0].name).toBe('Renamed elsewhere');
  });

  it('writes a pending change first when no other tab saved', async () => {
    const { store, storage } = await setup();
    await store.reorderCategory('c1', 5);
    await store.runBulkChanges(async () => {
      await store.updateBookmark('b0', 'Mine', 'https://site0.example/', null);
    });
    const stored = JSON.parse(storage.getItem('speedDialData')!)[0];
    expect(stored.order).toBe(5);
    expect(stored.bookmarks[0].title).toBe('Mine');
  });

  it('saves nothing when the stored library has become unreadable', async () => {
    const { store, undo, storage } = await setup();
    await expect(store.runBulkChanges(async () => {
      await store.updateBookmark('b0', 'Mine', 'https://site0.example/', null);
      storage.setItem('speedDialData', '{broken');
    })).rejects.toBeInstanceOf(store.BulkStoppedError);
    expect(storage.getItem('speedDialData')).toBe('{broken');
    expect(store.getCategories()[0].bookmarks[0].title).toBe('Title 0 - Site');
    await undo.undo();
    expect(storage.getItem('speedDialData')).toBe('{broken');
  });
});
