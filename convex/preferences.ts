import { query, mutation, type QueryCtx } from './_generated/server';
import { THEMES, clampNumber, sanitizeAccent } from './validation';
import { v } from 'convex/values';

const FOUNDING_MEMBER_CAP = 1000;

/**
 * Founding members so far, reading at most FOUNDING_MEMBER_CAP rows through
 * the by_founding_member index instead of scanning every user (#64).
 */
async function countFoundingMembers(ctx: QueryCtx): Promise<number> {
  const rows = await ctx.db
    .query('userPreferences')
    .withIndex('by_founding_member', (q) => q.gt('foundingMemberSince', 0))
    .take(FOUNDING_MEMBER_CAP);
  return rows.length;
}

export const getFoundingMemberStats = query({
  handler: async (ctx) => {
    return { count: await countFoundingMembers(ctx), cap: FOUNDING_MEMBER_CAP };
  },
});

export const get = query({
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const userId = identity.subject;
    return await ctx.db
      .query('userPreferences')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .first();
  },
});

export const set = mutation({
  args: {
    theme: v.string(),
    accentColorDark: v.optional(v.string()),
    accentColorLight: v.optional(v.string()),
    wireframeDark: v.optional(v.boolean()),
    wireframeLight: v.optional(v.boolean()),
    cardSize: v.float64(),
    pageWidth: v.float64(),
    showCardNames: v.boolean(),
    autofillUrl: v.optional(v.boolean()),
    openBookmarksInNewTab: v.optional(v.boolean()),
    useBruteProfilePicture: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    const userId = identity.subject;
    // Only known values (#48): the client never sends anything else.
    if (!(THEMES as readonly string[]).includes(args.theme)) throw new Error('Invalid theme');
    const accentColorDark = sanitizeAccent(args.accentColorDark);
    const accentColorLight = sanitizeAccent(args.accentColorLight);
    const cardSize = clampNumber(args.cardSize, 60, 120);
    const pageWidth = clampNumber(args.pageWidth, 50, 100);

    const existing = await ctx.db
      .query('userPreferences')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .first();

    const data = {
      theme: args.theme,
      accentColorDark,
      accentColorLight,
      wireframeDark: args.wireframeDark,
      wireframeLight: args.wireframeLight,
      cardSize,
      pageWidth,
      showCardNames: args.showCardNames,
      autofillUrl: args.autofillUrl,
      openBookmarksInNewTab: args.openBookmarksInNewTab,
      useBruteProfilePicture: args.useBruteProfilePicture,
      userId,
      updatedAt: Date.now(),
    };

    if (existing) {
      await ctx.db.patch(existing._id, data);
    } else {
      // Check if founding member slots are available
      const foundingCount = await countFoundingMembers(ctx);

      await ctx.db.insert('userPreferences', {
        ...data,
        ...(foundingCount < FOUNDING_MEMBER_CAP ? { foundingMemberSince: Date.now() } : {}),
      });
    }
  },
});
