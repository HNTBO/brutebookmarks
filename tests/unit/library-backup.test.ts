import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assignImportOrders, makeBackup, maxTopLevelOrder, planImport } from '../../src/utils/library-backup';
import { parseJSON } from '../../src/utils/bookmark-parsers';
import { importBulk as importMutation } from '../../convex/bookmarks';
import { create as createCategoryMutation } from '../../convex/categories';
import type { Category } from '../../src/types';

const client = vi.hoisted(() => ({ onUpdate: vi.fn(() => () => {}), mutation: vi.fn() }));
vi.mock('../../src/data/convex-client', () => ({ getConvexClient: () => client }));

const link = (title: string) => ({ id: `b-${title}`, title, url: `https://${title}.example/`, iconPath: null });
// The library shows: Work, [Media: Video, Music], Reading
const library: Category[] = [
  { id: 'c-music', name: 'Music', order: 2, groupId: 'g-media', bookmarks: [link('music')] },
  { id: 'c-reading', name: 'Reading', order: 3, bookmarks: [link('reading')] },
  { id: 'c-work', name: 'Work', order: 1, bookmarks: [link('work')] },
  { id: 'c-video', name: 'Video', order: 1, groupId: 'g-media', bookmarks: [link('video')] },
];
const groups = [{ id: 'g-media', name: 'Media', order: 2 }];

describe('backup plan (#57)', () => {
  it('lists categories in the order the library shows them, with their groups', () => {
    const plan = planImport(library, groups);
    expect(plan.categories.map((c) => [c.name, c.groupId])).toEqual([
      ['Work', undefined], ['Video', 'g-media'], ['Music', 'g-media'], ['Reading', undefined],
    ]);
    expect(plan.groups).toEqual([{ key: 'g-media', name: 'Media' }]);
  });

  it('imports a category whose group is missing as ungrouped, and keeps file order on ties', () => {
    const plan = planImport([
      { id: 'a', name: 'A', bookmarks: [], groupId: 'gone' },
      { id: 'b', name: 'B', bookmarks: [] },
    ]);
    expect(plan.categories.map((c) => [c.name, c.groupId])).toEqual([['A', undefined], ['B', undefined]]);
    expect(plan.groups).toEqual([]);
  });

  it('places imported items after every existing top-level item', () => {
    const existing = [{ order: 4 }, { order: 9, groupId: 'g' }, { order: 5, groupId: 'gone' }];
    // The category of a missing group is shown on its own, so it counts.
    expect(maxTopLevelOrder(existing, [{ id: 'g', order: 3 }])).toBe(5);
    const base = maxTopLevelOrder(existing, [{ id: 'g', order: 6 }]);
    expect(base).toBe(6);
    const { categories, groupOrders } = assignImportOrders(planImport(library, groups), base);
    expect(categories.map((c) => [c.name, c.order])).toEqual([['Work', 7], ['Video', 1], ['Music', 2], ['Reading', 9]]);
    expect(groupOrders.get('g-media')).toBe(8);
  });

  it('backs up the displayed sequence, so tied orders restore in the same order', () => {
    const video = library[3], music = library[0];
    // Displayed: Reading, then the Media group, although both have order 3.
    const backup = makeBackup([
      { type: 'category', category: { ...library[1], order: 3 } },
      { type: 'tabGroup', group: { id: 'g-media', name: 'Media', order: 3, categories: [video, music] } },
    ]);
    expect(backup.tabGroups).toEqual([{ id: 'g-media', name: 'Media', order: 2 }]);
    const plan = planImport(backup.categories, backup.tabGroups);
    expect(plan.categories.map((c) => c.name)).toEqual(['Reading', 'Video', 'Music']);
  });

  it('round-trips a version 2 backup and still reads the older bare array', () => {
    const file = JSON.stringify(makeBackup([
      { type: 'category', category: library[2] },
      { type: 'tabGroup', group: { ...groups[0], categories: [library[3], library[0]] } },
      { type: 'category', category: library[1] },
    ]));
    const parsed = parseJSON(file);
    expect(parsed.tabGroups).toEqual(groups);
    expect(parsed.categories.map((c) => c.groupId)).toEqual([undefined, 'g-media', 'g-media', undefined]);
    expect(parseJSON(JSON.stringify(library)).tabGroups).toEqual([]);
    expect(parseJSON(JSON.stringify({ version: 2, categories: [], tabGroups: [{ id: 1, name: 'x', order: 1 }] })).tabGroups).toEqual([]);
  });
});

class LocalStorageMock implements Storage {
  private store = new Map<string, string>();
  get length(): number { return this.store.size; }
  clear(): void { this.store.clear(); }
  getItem(key: string): string | null { return this.store.has(key) ? this.store.get(key)! : null; }
  key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
  removeItem(key: string): void { this.store.delete(key); }
  setItem(key: string, value: string): void { this.store.set(key, value); }
}

describe('local import and new categories (#57)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', new LocalStorageMock());
    localStorage.setItem('appMode', 'local');
    localStorage.setItem('speedDialData', JSON.stringify([
      { id: 'mine', name: 'Mine', order: 1, bookmarks: [] },
      { id: 'grouped', name: 'Grouped', order: 1, groupId: 'g-old', bookmarks: [] },
    ]));
    localStorage.setItem('speedDialTabGroups', JSON.stringify([{ id: 'g-old', name: 'Old group', order: 2 }]));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const layoutNames = (store: typeof import('../../src/data/store')) => store.getLayoutItems().map((item) =>
    item.type === 'category' ? item.category.name : `[${item.group.name}: ${item.group.categories.map((c) => c.name).join(', ')}]`);

  it('appends a backup after the existing library with its tab group', async () => {
    const store = await import('../../src/data/store');
    await store.initializeData();
    await store.importBulk(library, false, groups);
    expect(layoutNames(store)).toEqual(['Mine', '[Old group: Grouped]', 'Work', '[Media: Video, Music]', 'Reading']);
    const stored = JSON.parse(localStorage.getItem('speedDialTabGroups')!);
    expect(stored.map((g: { name: string }) => g.name)).toEqual(['Old group', 'Media']);
  });

  it('never reuses a group id that an existing ungrouped category still points at', async () => {
    localStorage.setItem('speedDialData', JSON.stringify([
      { id: 'orphan', name: 'Orphan', order: 1, groupId: 'g-media', bookmarks: [] },
    ]));
    localStorage.setItem('speedDialTabGroups', '[]');
    const store = await import('../../src/data/store');
    await store.initializeData();
    await store.importBulk(library, false, groups);
    expect(layoutNames(store)).toEqual(['Orphan', 'Work', '[Media: Video, Music]', 'Reading']);
    const media = JSON.parse(localStorage.getItem('speedDialTabGroups')!)[0];
    expect(media.id).not.toBe('g-media');
  });

  it('replaces the library and its groups with the backup', async () => {
    const store = await import('../../src/data/store');
    await store.initializeData();
    await store.importBulk(library, true, groups);
    expect(layoutNames(store)).toEqual(['Work', '[Media: Video, Music]', 'Reading']);
    expect(JSON.parse(localStorage.getItem('speedDialTabGroups')!).map((g: { name: string }) => g.name)).toEqual(['Media']);
  });

  it('restores both stored values when the library write fails after the groups write', async () => {
    const store = await import('../../src/data/store');
    await store.initializeData();
    const before = { data: localStorage.getItem('speedDialData'), groups: localStorage.getItem('speedDialTabGroups') };
    const layout = store.getLayoutItems();
    const setItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'speedDialData') throw new DOMException('Full', 'QuotaExceededError');
      setItem(key, value);
    });
    await expect(store.importBulk(library, true, groups)).rejects.toThrow('Full');
    expect(localStorage.getItem('speedDialData')).toBe(before.data);
    expect(localStorage.getItem('speedDialTabGroups')).toBe(before.groups);
    expect(store.getLayoutItems()).toBe(layout);

    // Without stored groups before, the new key is removed again.
    localStorage.removeItem('speedDialTabGroups');
    await expect(store.importBulk(library, true, groups)).rejects.toThrow('Full');
    expect(localStorage.getItem('speedDialTabGroups')).toBeNull();
  });

  it('adds a new local category last, as sync mode does', async () => {
    const store = await import('../../src/data/store');
    await store.initializeData();
    await store.createCategory('New');
    expect(layoutNames(store)).toEqual(['Mine', '[Old group: Grouped]', 'New']);
  });
});

type Row = { _id: string; table: string; userId: string; order: number; name?: string; groupId?: string };

function fakeCtx(rows: Row[]) {
  return {
    auth: { getUserIdentity: async () => ({ subject: 'me' }) },
    db: {
      get: async (id: string) => rows.find((r) => r._id === id) ?? null,
      query: (table: string) => ({
        withIndex: (_index: string, select: (q: { eq: (f: string, v: string) => string }) => string) => {
          const user = select({ eq: (_f, v) => v });
          const matches = rows.filter((r) => r.table === table && r.userId === user);
          return { collect: async () => matches, first: async () => matches[0] ?? null };
        },
      }),
      insert: async (table: string, fields: Omit<Row, '_id' | 'table'>) => {
        const id = `${table}-${rows.length}`;
        rows.push({ ...fields, table, _id: id } as Row);
        return id;
      },
      delete: async (id: string) => { rows.splice(rows.findIndex((r) => r._id === id), 1); },
      patch: async () => {},
    },
  };
}

type Handler<A> = { _handler(ctx: ReturnType<typeof fakeCtx>, args: A): Promise<unknown> };

describe('sync import and new categories (#57)', () => {
  const existing = (): Row[] => [
    { _id: 'c1', table: 'categories', userId: 'me', order: 1, name: 'Mine' },
    { _id: 'g1', table: 'tabGroups', userId: 'me', order: 5, name: 'Old group' },
    { _id: 'c2', table: 'categories', userId: 'me', order: 9, name: 'In group', groupId: 'g1' },
    { _id: 'w1', table: 'syncMeta', userId: 'me', order: 0 },
  ];

  it('appends groups and categories after every top-level item', async () => {
    const rows = existing();
    await (importMutation as unknown as Handler<unknown>)._handler(fakeCtx(rows), {
      replace: false,
      tabGroups: [{ name: 'Media' }],
      data: [
        { name: 'Work', bookmarks: [] },
        { name: 'Video', group: 0, bookmarks: [] },
        { name: 'Music', group: 0, bookmarks: [] },
        { name: 'Reading', bookmarks: [] },
      ],
    });
    const media = rows.find((r) => r.table === 'tabGroups' && r.name === 'Media')!;
    expect(media.order).toBe(7);
    const added = rows.filter((r) => r.table === 'categories').slice(2).map((r) => [r.name, r.order, r.groupId === media._id]);
    expect(added).toEqual([['Work', 6, false], ['Video', 1, true], ['Music', 2, true], ['Reading', 8, false]]);
  });

  it('refuses a category pointing at a group that is not in the import', async () => {
    await expect((importMutation as unknown as Handler<unknown>)._handler(fakeCtx(existing()), {
      data: [{ name: 'Lost', group: 1, bookmarks: [] }], tabGroups: [{ name: 'Only' }],
    })).rejects.toThrow('Unknown tab group');
  });

  it('creates an ungrouped category after tab groups as well as categories', async () => {
    const rows = existing();
    await (createCategoryMutation as unknown as Handler<unknown>)._handler(fakeCtx(rows), { name: 'New' });
    expect(rows.find((r) => r.name === 'New')!.order).toBe(6);
  });
});

describe('sync import request (#57)', () => {
  beforeEach(() => {
    vi.resetModules();
    client.mutation.mockReset();
  });

  it('sends the backup in layout order with group indexes, and no groups field without groups', async () => {
    const store = await import('../../src/data/store');
    store.activateConvex();
    await store.importBulk(library, false, groups);
    const args = client.mutation.mock.calls[0][1];
    expect(args.tabGroups).toEqual([{ name: 'Media' }]);
    expect(args.data.map((c: { name: string; group?: number }) => [c.name, c.group])).toEqual([
      ['Work', undefined], ['Video', 0], ['Music', 0], ['Reading', undefined],
    ]);

    await store.importBulk(library, false);
    expect(client.mutation.mock.calls[1][1]).not.toHaveProperty('tabGroups');
  });
});

describe('import limits per account (#48 with #57)', () => {
  const rowsWith = (categories: number, groups: number): Row[] => [
    ...Array.from({ length: categories }, (_, i) => ({ _id: `c${i}`, table: 'categories', userId: 'me', order: i + 1, name: `C${i}` })),
    ...Array.from({ length: groups }, (_, i) => ({ _id: `g${i}`, table: 'tabGroups', userId: 'me', order: 1000 + i, name: `G${i}` })),
  ];
  const run = (rows: Row[], args: unknown) => (importMutation as unknown as Handler<unknown>)._handler(fakeCtx(rows), args);

  it('refuses an append that would pass the tab group limit', async () => {
    await expect(run(rowsWith(0, 200), {
      tabGroups: [{ name: 'One more' }], data: [{ name: 'In it', group: 0, bookmarks: [] }],
    })).rejects.toThrow('Tab group limit reached');
  });

  it('counts only the tab groups the import really creates', async () => {
    const rows = rowsWith(0, 199);
    await run(rows, {
      tabGroups: [{ name: 'Used' }, { name: 'Unused' }],
      data: [{ name: 'A', group: 0, bookmarks: [] }, { name: 'B', group: 0, bookmarks: [] }],
    });
    expect(rows.filter((r) => r.table === 'tabGroups')).toHaveLength(200);
  });

  it('refuses an append that would pass the category limit', async () => {
    await expect(run(rowsWith(499, 0), {
      data: [{ name: 'A', bookmarks: [] }, { name: 'B', bookmarks: [] }],
    })).rejects.toThrow('Category limit reached');
  });

  it('counts only the imported items on Replace', async () => {
    const rows = rowsWith(499, 200);
    await run(rows, { replace: true, tabGroups: [{ name: 'G' }], data: [{ name: 'A', group: 0, bookmarks: [] }] });
    expect(rows.filter((r) => r.table === 'tabGroups').map((r) => r.name)).toEqual(['G']);
  });
});
