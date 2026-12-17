import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class LocalStorageMock implements Storage {
  private store = new Map<string, string>();
  get length(): number { return this.store.size; }
  clear(): void { this.store.clear(); }
  getItem(key: string): string | null { return this.store.has(key) ? this.store.get(key)! : null; }
  key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
  removeItem(key: string): void { this.store.delete(key); }
  setItem(key: string, value: string): void { this.store.set(key, value); }
}

async function loadStore() {
  vi.resetModules();
  const store = await import('../../src/data/store');
  const undo = await import('../../src/features/undo');
  return { store, undo };
}

const allBookmarkIds = (categories: { bookmarks: { id: string }[] }[]) =>
  categories.flatMap((category) => category.bookmarks.map((bookmark) => bookmark.id));

describe('local IDs', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new LocalStorageMock());
    localStorage.setItem('appMode', 'local');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('seeds every category and bookmark with a unique ID', async () => {
    const { store } = await loadStore();
    await store.initializeData();
    store.seedLocalDefaults();
    const categories = store.getCategories();
    const bookmarkIds = allBookmarkIds(categories);
    expect(bookmarkIds.length).toBeGreaterThan(20);
    expect(new Set(bookmarkIds).size).toBe(bookmarkIds.length);
    const categoryIds = categories.map((category) => category.id);
    expect(new Set(categoryIds).size).toBe(categoryIds.length);
  });

  it('deleting a seeded bookmark removes that bookmark and no other', async () => {
    const { store } = await loadStore();
    await store.initializeData();
    store.seedLocalDefaults();
    const before = store.getCategories().flatMap((category) => category.bookmarks.map((bookmark) => ({ ...bookmark, categoryId: category.id })));
    // The first bookmark of the second category used to share its ID with the
    // first bookmark of the first category.
    const second = store.getCategories()[1].bookmarks[0];
    await store.deleteBookmarkById(second.id);
    const after = allBookmarkIds(store.getCategories());
    expect(after).toEqual(before.filter((bookmark) => bookmark.id !== second.id).map((bookmark) => bookmark.id));
  });

  it('bulk creates in the same millisecond and undoing a category delete keep IDs unique', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const { store, undo } = await loadStore();
    await store.initializeData();
    const categoryId = await store.createCategory('Work');
    for (let i = 0; i < 6; i++) {
      await store.createBookmark(categoryId, `Link ${i}`, `https://example.com/${i}`, null);
    }
    expect(new Set(allBookmarkIds(store.getCategories())).size).toBe(6);

    await store.deleteCategory(categoryId);
    await undo.undo();
    const restored = allBookmarkIds(store.getCategories());
    expect(restored).toHaveLength(6);
    expect(new Set(restored).size).toBe(6);
  });

  it('repairs duplicate IDs already saved in a local library', async () => {
    localStorage.setItem('speedDialData', JSON.stringify([
      { id: 'c1', name: 'Music', order: 1, bookmarks: [{ id: 'b-1', title: 'Spotify', url: 'https://spotify.com/', iconPath: null }] },
      { id: 'c1', name: 'Video', order: 2, bookmarks: [{ id: 'b-1', title: 'YouTube', url: 'https://youtube.com/', iconPath: null }] },
    ]));
    const { store } = await loadStore();
    await store.initializeData();
    const [music, video] = store.getCategories();
    expect(music.id).toBe('c1');
    expect(music.bookmarks[0].id).toBe('b-1');
    expect(video.id).not.toBe('c1');
    expect(video.bookmarks[0].id).not.toBe('b-1');

    await store.deleteBookmarkById('b-1');
    expect(store.getCategories().map((category) => category.bookmarks.map((bookmark) => bookmark.title))).toEqual([[], ['YouTube']]);
    // The repair is saved, so the next load keeps the new IDs.
    const saved = JSON.parse(localStorage.getItem('speedDialData')!);
    expect(saved[1].bookmarks[0].id).toBe(video.bookmarks[0].id);
  });

  it('leaves synced data alone', async () => {
    localStorage.setItem('appMode', 'sync');
    const cached = JSON.stringify([
      { id: 'c1', name: 'A', bookmarks: [{ id: 'same', title: 'A', url: 'https://a.example/', iconPath: null }] },
      { id: 'c2', name: 'B', bookmarks: [{ id: 'same', title: 'B', url: 'https://b.example/', iconPath: null }] },
    ]);
    localStorage.setItem('speedDialData', cached);
    const { store } = await loadStore();
    await store.initializeData();
    expect(localStorage.getItem('speedDialData')).toBe(cached);
  });
});
