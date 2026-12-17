import { describe, expect, it } from 'vitest';
import { setGroup, create as createCategory, reorder as reorderCategory } from '../../convex/categories';
import { mergeInto, create as createTabGroup, update as updateTabGroup } from '../../convex/tabGroups';
import { set as setPreferences } from '../../convex/preferences';
import { seedDefaults } from '../../convex/seed';
import { reorder as reorderBookmark } from '../../convex/bookmarks';

type Row = Record<string, unknown> & { _id: string; userId?: string };

/** A tiny in-memory stand-in for the Convex ctx used by these handlers. */
function makeCtx(rows: Row[], userId = 'me') {
  let next = 1;
  const table = (id: string) => id.split(':')[0];
  const query = (name: string) => {
    let filtered = rows.filter((r) => table(r._id) === name);
    const chain = {
      withIndex: (_index: string, build?: (q: { eq(field: string, value: unknown): unknown }) => unknown) => {
        const conditions: [string, unknown][] = [];
        const q = { eq(field: string, value: unknown) { conditions.push([field, value]); return q; } };
        build?.(q);
        filtered = filtered.filter((r) => conditions.every(([field, value]) => r[field] === value));
        return chain;
      },
      collect: async () => filtered,
      first: async () => filtered[0] ?? null,
      take: async (n: number) => filtered.slice(0, n),
      unique: async () => filtered[0] ?? null,
    };
    return chain;
  };
  return {
    rows,
    auth: { getUserIdentity: async () => ({ subject: userId }) },
    db: {
      get: async (id: string) => rows.find((r) => r._id === id) ?? null,
      query,
      insert: async (name: string, doc: Record<string, unknown>) => {
        const _id = `${name}:${next++}`;
        rows.push({ _id, ...doc });
        return _id;
      },
      patch: async (id: string, patch: Record<string, unknown>) => {
        const row = rows.find((r) => r._id === id)!;
        Object.assign(row, patch);
      },
      delete: async (id: string) => { rows.splice(rows.findIndex((r) => r._id === id), 1); },
    },
  };
}

// Registered Convex functions expose their handler for direct calls.
const run = <A>(fn: unknown, ctx: unknown, args: A) => (fn as { _handler(c: unknown, a: A): Promise<unknown> })._handler(ctx, args);

describe('categories.setGroup', () => {
  it('refuses a tab group that belongs to someone else', async () => {
    const ctx = makeCtx([
      { _id: 'categories:1', userId: 'me', name: 'Mine', order: 1 },
      { _id: 'tabGroups:9', userId: 'other', name: 'Theirs', order: 1 },
    ]);
    await expect(run(setGroup, ctx, { id: 'categories:1', groupId: 'tabGroups:9' })).rejects.toThrow('Tab group not found');
  });

  it('keeps the position of a drop between two tabs (#55)', async () => {
    const ctx = makeCtx([
      { _id: 'categories:1', userId: 'me', name: 'Moving', order: 5 },
      { _id: 'categories:2', userId: 'me', name: 'A', order: 1, groupId: 'tabGroups:3' },
      { _id: 'categories:4', userId: 'me', name: 'B', order: 2, groupId: 'tabGroups:3' },
      { _id: 'tabGroups:3', userId: 'me', name: 'Group', order: 1 },
    ]);
    await run(setGroup, ctx, { id: 'categories:1', groupId: 'tabGroups:3', order: 1.5 });
    expect(ctx.rows.find((r) => r._id === 'categories:1')).toMatchObject({ groupId: 'tabGroups:3', order: 1.5 });
    await run(setGroup, ctx, { id: 'categories:1', groupId: 'tabGroups:3' });
    expect(ctx.rows.find((r) => r._id === 'categories:1')!.order).toBe(3);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('refuses a non-finite order (%s)', async (order) => {
    const ctx = makeCtx([{ _id: 'categories:1', userId: 'me', name: 'Mine', order: 1 }]);
    await expect(run(setGroup, ctx, { id: 'categories:1', order })).rejects.toThrow('Invalid order');
    await expect(run(reorderCategory, ctx, { id: 'categories:1', order })).rejects.toThrow('Invalid order');
  });
});

describe('tab groups', () => {
  it('refuses merging a group into itself', async () => {
    const ctx = makeCtx([{ _id: 'tabGroups:1', userId: 'me', name: 'G', order: 1 }]);
    await expect(run(mergeInto, ctx, { sourceId: 'tabGroups:1', targetId: 'tabGroups:1' })).rejects.toThrow('into itself');
    expect(ctx.rows).toHaveLength(1);
  });

  it('refuses names over 200 characters', async () => {
    const ctx = makeCtx([{ _id: 'tabGroups:1', userId: 'me', name: 'G', order: 1 }]);
    await expect(run(createTabGroup, ctx, { name: 'x'.repeat(201) })).rejects.toThrow('too long');
    await expect(run(updateTabGroup, ctx, { id: 'tabGroups:1', name: 'x'.repeat(201) })).rejects.toThrow('too long');
  });
});

describe('caps', () => {
  it('stops creating categories past the per-user limit', async () => {
    const rows: Row[] = Array.from({ length: 500 }, (_, i) => ({ _id: `categories:${i + 100}`, userId: 'me', name: `C${i}`, order: i }));
    await expect(run(createCategory, makeCtx(rows), { name: 'One more' })).rejects.toThrow('limit');
  });
});

describe('preferences.set', () => {
  const base = { theme: 'dark', cardSize: 90, pageWidth: 100, showCardNames: true };

  it('refuses unknown themes and malformed accents', async () => {
    await expect(run(setPreferences, makeCtx([]), { ...base, theme: 'x'.repeat(5000) })).rejects.toThrow('Invalid theme');

    await expect(run(setPreferences, makeCtx([]), { ...base, cardSize: Number.NaN })).rejects.toThrow('Invalid number');
  });

  it('clamps sizes into their ranges and drops a malformed accent', async () => {
    const ctx = makeCtx([{ _id: 'userPreferences:1', userId: 'me', theme: 'dark', cardSize: 90, pageWidth: 100, showCardNames: true }]);
    await run(setPreferences, ctx, { ...base, cardSize: 1e9, pageWidth: -5, accentColorLight: '#aabbcc', accentColorDark: 'red; background:url(x)' });
    expect(ctx.rows[0]).toMatchObject({ cardSize: 120, pageWidth: 50, accentColorLight: '#aabbcc', accentColorDark: undefined });
  });
});

describe('seedDefaults', () => {
  it('builds the sample library on the server and ignores client-sent items', async () => {
    const ctx = makeCtx([]);
    await run(seedDefaults, ctx, { items: [{ type: 'standalone', name: 'Evil', order: 1, categories: [
      { name: 'Evil', order: 1, bookmarks: [{ title: 'x', url: 'javascript:alert(1)', order: 1 }] },
    ] }] });
    const urls = ctx.rows.filter((r) => r._id.startsWith('bookmarks:')).map((r) => r.url as string);
    expect(urls.length).toBeGreaterThan(10);
    expect(urls.every((url) => /^https:\/\//.test(url))).toBe(true);
    expect(ctx.rows.some((r) => r.name === 'Evil')).toBe(false);
  });
});

describe('bookmarks.reorder', () => {
  it('refuses a non-finite order', async () => {
    const ctx = makeCtx([{ _id: 'bookmarks:1', userId: 'me', title: 't', url: 'https://a.example/', order: 1, categoryId: 'categories:1' }]);
    await expect(run(reorderBookmark, ctx, { id: 'bookmarks:1', order: Number.NaN })).rejects.toThrow('Invalid order');
  });
});

describe('cap boundaries', () => {
  const bookmarks = (count: number, categoryId: string): Row[] => Array.from({ length: count }, (_, i) => ({
    _id: `bookmarks:${categoryId}-${i}`, userId: 'me', title: `B${i}`, url: 'https://a.example/', order: i + 1, categoryId,
  }));

  it('allows the 5000th bookmark in a category and refuses the 5001st, including moves into it', async () => {
    const { create, update, reorder } = await import('../../convex/bookmarks');
    const ctx = makeCtx([
      { _id: 'categories:full', userId: 'me', name: 'Full', order: 1 },
      { _id: 'categories:other', userId: 'me', name: 'Other', order: 2 },
      ...bookmarks(4999, 'categories:full'),
      { _id: 'bookmarks:mover', userId: 'me', title: 'Mover', url: 'https://m.example/', order: 1, categoryId: 'categories:other' },
    ]);
    await run(create, ctx, { categoryId: 'categories:full', title: '5000th', url: 'https://ok.example/' });
    await expect(run(create, ctx, { categoryId: 'categories:full', title: '5001st', url: 'https://ok.example/' })).rejects.toThrow('full');
    await expect(run(update, ctx, { id: 'bookmarks:mover', title: 'Mover', url: 'https://m.example/', categoryId: 'categories:full' })).rejects.toThrow('full');
    await expect(run(reorder, ctx, { id: 'bookmarks:mover', order: 2, categoryId: 'categories:full' })).rejects.toThrow('full');
  });

  it('allows the 200th tab group and refuses the 201st, in both create paths', async () => {
    const groups: Row[] = Array.from({ length: 199 }, (_, i) => ({ _id: `tabGroups:${i + 100}`, userId: 'me', name: `G${i}`, order: i }));
    const ctx = makeCtx([...groups, { _id: 'categories:1', userId: 'me', name: 'C', order: 1 }]);
    await run(createTabGroup, ctx, { name: 'Two hundredth' });
    await expect(run(createTabGroup, ctx, { name: 'Too many' })).rejects.toThrow('limit');
    const { createWithCategories } = await import('../../convex/tabGroups');
    await expect(run(createWithCategories, ctx, { name: 'Too many', categoryIds: ['categories:1'] })).rejects.toThrow('limit');
  });

  it('allows the 500th category', async () => {
    const rows: Row[] = Array.from({ length: 499 }, (_, i) => ({ _id: `categories:${i + 100}`, userId: 'me', name: `C${i}`, order: i }));
    await expect(run(createCategory, makeCtx(rows), { name: 'Five hundredth' })).resolves.toBeTruthy();
  });
});
