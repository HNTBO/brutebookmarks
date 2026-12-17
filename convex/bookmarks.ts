import { query, mutation } from './_generated/server';
import type { MutationCtx } from './_generated/server';
import { ConvexError, v } from 'convex/values';
import { IMPORT_CAPACITY, isTransactionByteLimit, validateSyncImportCount } from '../src/shared/import-capacity';
import { bumpUserWatermark } from './syncMeta';
import { sameBookmarkIcon } from '../src/shared/bookmark-icon';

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
      patch.categoryId = categoryId;
    }
    await ctx.db.patch(id, patch);
    await bumpUserWatermark(ctx, userId);
  },
});

export const importBulk = mutation({
  args: {
    replace: v.optional(v.boolean()),
    data: v.array(
      v.object({
        name: v.string(),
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
  handler: async (ctx, { data, replace }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    const userId = identity.subject;

    validateSyncImportCount(data);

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

      for (let ci = 0; ci < data.length; ci++) {
        const cat = data[ci];
        const categoryId = await ctx.db.insert('categories', {
          name: cat.name,
          order: ci + 1,
          userId,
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
