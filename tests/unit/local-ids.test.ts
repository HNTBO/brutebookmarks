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
    vi.restoreAllMocks();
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

  it('categories and tab groups created in the same millisecond get unique IDs', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const { store } = await loadStore();
    await store.initializeData();
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push(await store.createCategory(`Cat ${i}`));
    expect(new Set(ids).size).toBe(4);
    await store.createTabGroup('First', [ids[0], ids[1]]);
    await store.createTabGroup('Second', [ids[2], ids[3]]);
    const groups = store.getTabGroups();
    expect(groups.map((group) => group.name).sort()).toEqual(['First', 'Second']);
    expect(new Set(groups.map((group) => group.id)).size).toBe(2);
    expect(groups.map((group) => group.categories.map((category) => category.name)).sort()).toEqual([['Cat 0', 'Cat 1'], ['Cat 2', 'Cat 3']]);
  });

  it('does not overwrite an unreadable stored entry while repairing the other', async () => {
    localStorage.setItem('speedDialData', '{not json');
    localStorage.setItem('speedDialTabGroups', JSON.stringify([
      { id: 'g1', name: 'First', order: 1 },
      { id: 'g1', name: 'Repeat', order: 2 },
    ]));
    const { store } = await loadStore();
    await store.initializeData();
    expect(localStorage.getItem('speedDialData')).toBe('{not json');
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

    // The repair is saved by initializeData itself, so a reload keeps the new IDs.
    const saved = JSON.parse(localStorage.getItem('speedDialData')!);
    expect(saved[1].id).toBe(video.id);
    expect(saved[1].bookmarks[0].id).toBe(video.bookmarks[0].id);
    const { store: reloaded } = await loadStore();
    await reloaded.initializeData();
    expect(reloaded.getCategories()[1].bookmarks[0].id).toBe(video.bookmarks[0].id);

    await reloaded.deleteBookmarkById('b-1');
    expect(reloaded.getCategories().map((category) => category.bookmarks.map((bookmark) => bookmark.title))).toEqual([[], ['YouTube']]);
  });

  it('still loads the repaired library when saving the repair fails', async () => {
    localStorage.setItem('speedDialData', JSON.stringify([
      { id: 'c1', name: 'A', bookmarks: [{ id: 'dup', title: 'A', url: 'https://a.example/', iconPath: null }] },
      { id: 'c2', name: 'B', bookmarks: [{ id: 'dup', title: 'B', url: 'https://b.example/', iconPath: null }] },
    ]));
    const full = new DOMException('Quota exceeded', 'QuotaExceededError');
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw full; });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { store } = await loadStore();
    await expect(store.initializeData()).resolves.toBeUndefined();
    const ids = allBookmarkIds(store.getCategories());
    expect(ids[0]).toBe('dup');
    expect(new Set(ids).size).toBe(2);
    expect(console.warn).toHaveBeenCalled();
  });

  it('drops repeated tab group records, keeping the first', async () => {
    localStorage.setItem('speedDialData', JSON.stringify([
      { id: 'c1', name: 'A', order: 1, groupId: 'g1', bookmarks: [] },
      { id: 'c2', name: 'B', order: 2, groupId: 'g1', bookmarks: [] },
    ]));
    localStorage.setItem('speedDialTabGroups', JSON.stringify([
      { id: 'g1', name: 'First', order: 1 },
      { id: 'g1', name: 'Repeat', order: 2 },
    ]));
    const { store } = await loadStore();
    await store.initializeData();
    expect(store.getTabGroups().map((group) => group.name)).toEqual(['First']);
    expect(JSON.parse(localStorage.getItem('speedDialTabGroups')!)).toEqual([{ id: 'g1', name: 'First', order: 1 }]);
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
