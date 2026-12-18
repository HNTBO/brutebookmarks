import { query, mutation } from './_generated/server';
import type { MutationCtx } from './_generated/server';
import type { Id } from './_generated/dataModel';
import { ConvexError, v } from 'convex/values';
import { IMPORT_CAPACITY, isTransactionByteLimit, validateSyncImportCount } from '../src/shared/import-capacity';
import { bumpUserWatermark } from './syncMeta';
import { sameBookmarkIcon } from '../src/shared/bookmark-icon';
import { MAX_BOOKMARKS_PER_CATEGORY, MAX_CATEGORIES_PER_USER, MAX_TAB_GROUPS_PER_USER, validateOrder } from './validation';

const MAX_TITLE_LENGTH = 500;
const MAX_URL_LENGTH = 2048;
const MAX_NAME_LENGTH = 200;
const MAX_ICON_PATH_LENGTH = 50000;

function validateUrl(url: string): void {
  if (url.length > MAX_URL_LENGTH) {
    throw new Error(`URL exceeds maximum length of ${MAX_URL_LENGTH}`);
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Invalid URL scheme: ${parsed.protocol} — only http and https are allowed`);
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Invalid URL scheme')) throw e;
    throw new Error('Invalid URL format');
  }
}

const INVALID_IMPORT_ITEM = 'INVALID_IMPORT_ITEM';

/** A readable, unredacted import error that names the item at fault. */
function invalidImportItem(category: string, title: string | null, reason: string): ConvexError<{ code: string; message: string }> {
  const short = (text: string) => (text.length > 60 ? `${text.slice(0, 59)}…` : text);
  const where = title === null ? `Category "${short(category)}"` : `Bookmark "${short(title)}" in "${short(category)}"`;
  return new ConvexError({ code: INVALID_IMPORT_ITEM, message: `${where} can't be imported: ${reason}.` });
}

function validateIconPath(iconPath: string): void {
  if (iconPath.length > MAX_ICON_PATH_LENGTH) {
    throw new Error('Icon path exceeds maximum length');
  }
  if (
    !iconPath.startsWith('data:') &&
    !iconPath.startsWith('http://') &&
    !iconPath.startsWith('https://')
  ) {
    throw new Error('Invalid icon path: must be http, https, or data URI');
  }
}

export const listAll = query({
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    const userId = identity.subject;
    return await ctx.db
      .query('bookmarks')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect();
  },
});

export const create = mutation({
  args: {
    categoryId: v.id('categories'),
    title: v.string(),
    url: v.string(),
    iconPath: v.optional(v.string()),
    importedFavicon: v.optional(v.literal(true)),
  },
  handler: async (ctx, { categoryId, title, url, iconPath, importedFavicon }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    const userId = identity.subject;

    if (title.length > MAX_TITLE_LENGTH) throw new Error('Title too long');
    validateUrl(url);
    if (iconPath) validateIconPath(iconPath);

    // Verify category ownership
    const category = await ctx.db.get(categoryId);
    if (!category || category.userId !== userId) {
      throw new Error('Category not found');
    }

    // Find max order among siblings
    const siblings = await ctx.db
      .query('bookmarks')
      .withIndex('by_category_order', (q) => q.eq('categoryId', categoryId))
      .collect();
    if (siblings.length >= MAX_BOOKMARKS_PER_CATEGORY) throw new Error('This category is full');
    const maxOrder = siblings.reduce((max, b) => Math.max(max, b.order), 0);

    const bookmarkId = await ctx.db.insert('bookmarks', {
      title,
      url,
      iconPath: iconPath ?? undefined,
      importedFavicon,
      categoryId,
      order: maxOrder + 1,
      userId,
    });
    await bumpUserWatermark(ctx, userId);
    return bookmarkId;
  },
});

export const update = mutation({
  args: {
    id: v.id('bookmarks'),
    title: v.string(),
    url: v.string(),
    iconPath: v.optional(v.string()),
    importedFavicon: v.optional(v.boolean()),
    categoryId: v.optional(v.id('categories')),
  },
  handler: async (ctx, { id, title, url, iconPath, importedFavicon, categoryId }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    const userId = identity.subject;

    if (title.length > MAX_TITLE_LENGTH) throw new Error('Title too long');
    validateUrl(url);
    if (iconPath) validateIconPath(iconPath);

    const bookmark = await ctx.db.get(id);
    if (!bookmark || bookmark.userId !== userId) {
      throw new Error('Bookmark not found');
    }

    // An older editor can save a title without knowing about the marker.
    const keepBrowserIcon = importedFavicon ?? (iconPath === bookmark.iconPath && bookmark.importedFavicon);
    const patch: Record<string, unknown> = {
      title, url, iconPath, importedFavicon: keepBrowserIcon && iconPath?.startsWith('data:') ? true : undefined,
    };

    if (categoryId !== undefined && categoryId !== bookmark.categoryId) {
      const targetCategory = await ctx.db.get(categoryId);
      if (!targetCategory || targetCategory.userId !== userId) {
        throw new Error('Target category not found');
      }
      // Place at end of target category
      const siblings = await ctx.db
        .query('bookmarks')
        .withIndex('by_category_order', (q) => q.eq('categoryId', categoryId))
        .collect();
      if (siblings.length >= MAX_BOOKMARKS_PER_CATEGORY) throw new Error('This category is full');
      const maxOrder = siblings.reduce((max, b) => Math.max(max, b.order), 0);
      patch.categoryId = categoryId;
      patch.order = maxOrder + 1;
    }

    await ctx.db.patch(id, patch);
    await bumpUserWatermark(ctx, userId);
  },
});

// Compare and patch inside one Convex transaction, including edits from other clients.
export const replaceIcon = mutation({
  args: {
    id: v.id('bookmarks'),
    expected: v.object({
      url: v.string(),
      iconPath: v.union(v.string(), v.null()),
      importedFavicon: v.optional(v.literal(true)),
    }),
    iconPath: v.union(v.string(), v.null()),
    importedFavicon: v.optional(v.literal(true)),
  },
  handler: async (ctx, { id, expected, iconPath, importedFavicon }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    const bookmark = await ctx.db.get(id);
    if (!bookmark || bookmark.userId !== identity.subject || !sameBookmarkIcon(bookmark, expected)) return false;
    if (iconPath) validateIconPath(iconPath);
    await ctx.db.patch(id, {
      iconPath: iconPath ?? undefined,
      importedFavicon: iconPath?.startsWith('data:') ? importedFavicon : undefined,
    });
    await bumpUserWatermark(ctx, identity.subject);
    return true;
  },
});

export const remove = mutation({
  args: { id: v.id('bookmarks') },
  handler: async (ctx, { id }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');

    const bookmark = await ctx.db.get(id);
    if (!bookmark || bookmark.userId !== identity.subject) {
      throw new Error('Bookmark not found');
    }
    await ctx.db.delete(id);
    await bumpUserWatermark(ctx, identity.subject);
  },
});

export const reorder = mutation({
  args: {
    id: v.id('bookmarks'),
    order: v.float64(),
    categoryId: v.optional(v.id('categories')),
  },
  handler: async (ctx, { id, order, categoryId }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    validateOrder(order);
    const userId = identity.subject;

    const bookmark = await ctx.db.get(id);
    if (!bookmark || bookmark.userId !== userId) {
      throw new Error('Bookmark not found');
    }

    const patch: { order: number; categoryId?: typeof categoryId } = { order };
    if (categoryId !== undefined) {
      // Verify target category ownership
      const targetCategory = await ctx.db.get(categoryId);
      if (!targetCategory || targetCategory.userId !== userId) {
        throw new Error('Target category not found');
      }
      if (categoryId !== bookmark.categoryId) {
        const full = (await ctx.db
          .query('bookmarks')
          .withIndex('by_category_order', (q) => q.eq('categoryId', categoryId))
          .take(MAX_BOOKMARKS_PER_CATEGORY)).length >= MAX_BOOKMARKS_PER_CATEGORY;
        if (full) throw new Error('This category is full');
      }
      patch.categoryId = categoryId;
    }
    await ctx.db.patch(id, patch);
    await bumpUserWatermark(ctx, userId);
  },
});

export const importBulk = mutation({
  args: {
    replace: v.optional(v.boolean()),
    // Tab groups in display order; a category's `group` is an index here (#57).
    tabGroups: v.optional(v.array(v.object({ name: v.string() }))),
    data: v.array(
      v.object({
        name: v.string(),
        group: v.optional(v.number()),
        bookmarks: v.array(
          v.object({
            title: v.string(),
            url: v.string(),
            iconPath: v.optional(v.string()),
            importedFavicon: v.optional(v.literal(true)),
          }),
        ),
      }),
    ),
  },
  handler: async (ctx, { data, replace, tabGroups = [] }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    const userId = identity.subject;

    validateSyncImportCount(data);
    if (tabGroups.length > data.length) throw new Error('More tab groups than categories');
    for (const group of tabGroups) {
      if (group.name.length > MAX_NAME_LENGTH) throw new Error('Tab group name too long');
    }
    for (const cat of data) {
      if (cat.group !== undefined && !(Number.isInteger(cat.group) && cat.group >= 0 && cat.group < tabGroups.length)) {
        throw new Error('Unknown tab group in import');
      }
    }

    // Validate all fields before inserting anything. Plain errors are
    // redacted in production, so name the offending item in a ConvexError.
    for (const cat of data) {
      if (cat.name.length > MAX_NAME_LENGTH) throw invalidImportItem(cat.name, null, 'the category name is too long');
      for (const bk of cat.bookmarks) {
        try {
          if (bk.title.length > MAX_TITLE_LENGTH) throw new Error('the title is too long');
          validateUrl(bk.url);
          if (bk.iconPath) validateIconPath(bk.iconPath);
        } catch (err) {
          throw invalidImportItem(cat.name, bk.title, err instanceof Error ? err.message : 'it is invalid');
        }
      }
    }

    try {
      if (replace) {
        if (data.length === 0) throw new Error('No categories to import');
        await deleteUserLibrary(ctx, userId);
      }

      // Imported items go after everything already in the library, in the
      // order they arrive: each ungrouped category and each tab group takes
      // the next top-level order, and a group's categories count from 1.
      let next = 0;
      let existingCategories = 0;
      let existingGroups = 0;
      if (!replace) {
        for (const table of ['categories', 'tabGroups'] as const) {
          const rows = await ctx.db.query(table).withIndex('by_user', (q) => q.eq('userId', userId)).collect();
          if (table === 'categories') existingCategories = rows.length;
          else existingGroups = rows.length;
          for (const row of rows) {
            if (table === 'tabGroups' || !('groupId' in row && row.groupId)) next = Math.max(next, row.order);
          }
        }
      }
      // The per-account limits apply to imports as well (#48).
      if (existingCategories + data.length > MAX_CATEGORIES_PER_USER) throw new Error('Category limit reached');
      // Groups are created only for the declarations a category uses.
      const newGroups = new Set(data.flatMap((cat) => (cat.group === undefined ? [] : [cat.group]))).size;
      if (existingGroups + newGroups > MAX_TAB_GROUPS_PER_USER) throw new Error('Tab group limit reached');
      const groupIds = new Map<number, Id<'tabGroups'>>();
      const groupSizes = new Map<number, number>();
      for (const cat of data) {
        let groupId: Id<'tabGroups'> | undefined;
        let order: number;
        if (cat.group === undefined) {
          order = ++next;
        } else {
          groupId = groupIds.get(cat.group);
          if (!groupId) {
            groupId = await ctx.db.insert('tabGroups', { name: tabGroups[cat.group].name, order: ++next, userId });
            groupIds.set(cat.group, groupId);
          }
          order = (groupSizes.get(cat.group) ?? 0) + 1;
          groupSizes.set(cat.group, order);
        }
        const categoryId = await ctx.db.insert('categories', {
          name: cat.name,
          order,
          userId,
          ...(groupId ? { groupId } : {}),
        });
        for (let bi = 0; bi < cat.bookmarks.length; bi++) {
          const bk = cat.bookmarks[bi];
          await ctx.db.insert('bookmarks', {
            title: bk.title,
            url: bk.url,
            iconPath: bk.iconPath ?? undefined,
            importedFavicon: bk.importedFavicon,
            categoryId,
            order: bi + 1,
            userId,
          });
        }
      }
      await bumpUserWatermark(ctx, userId);
    } catch (error) {
      if (isTransactionByteLimit(error)) throw new ConvexError(IMPORT_CAPACITY);
      throw error;
    }
  },
});

async function deleteUserLibrary(ctx: MutationCtx, userId: string): Promise<void> {
  for (const table of ['bookmarks', 'categories', 'tabGroups'] as const) {
    const rows = await ctx.db
      .query(table)
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect();
    for (const row of rows) {
      await ctx.db.delete(row._id);
    }
  }
}

export const eraseAll = mutation({
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    await deleteUserLibrary(ctx, identity.subject);
    await bumpUserWatermark(ctx, identity.subject);
  },
});
