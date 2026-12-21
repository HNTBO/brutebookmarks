import { internalQuery, mutation } from './_generated/server';

const LOCAL_USERS_KEY = 'local_users';

export const recordLocalUser = mutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db
      .query('usageCounters')
      .withIndex('by_key', (q) => q.eq('key', LOCAL_USERS_KEY))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, { count: existing.count + 1 });
    } else {
      await ctx.db.insert('usageCounters', {
        key: LOCAL_USERS_KEY,
        count: 1,
      });
    }
  },
});

export const getUserCounts = internalQuery({
  args: {},
  handler: async (ctx) => {
    const counter = await ctx.db
      .query('usageCounters')
      .withIndex('by_key', (q) => q.eq('key', LOCAL_USERS_KEY))
      .first();
    const localUsers = counter?.count ?? 0;
    const syncedUsers = (await ctx.db.query('userPreferences').collect()).length;

    return {
      localUsers,
      syncedUsers,
      totalUsers: localUsers + syncedUsers,
    };
  },
});
