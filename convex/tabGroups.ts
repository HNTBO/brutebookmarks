import { query, mutation } from './_generated/server';
import { v } from 'convex/values';
import { bumpUserWatermark } from './syncMeta';
import { MAX_TAB_GROUPS_PER_USER, validateName, validateOrder } from './validation';

export const list = query({
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    const userId = identity.subject;
    return await ctx.db
      .query('tabGroups')
      .withIndex('by_user_order', (q) => q.eq('userId', userId))
      .collect();
  },
});

export const reorder = mutation({
  args: { id: v.id('tabGroups'), order: v.float64() },
  handler: async (ctx, { id, order }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    validateOrder(order);

    const group = await ctx.db.get(id);
    if (!group || group.userId !== identity.subject) {
      throw new Error('Tab group not found');
    }
    await ctx.db.patch(id, { order });
    await bumpUserWatermark(ctx, identity.subject);
  },
});

export const mergeInto = mutation({
  args: {
    sourceId: v.id('tabGroups'),
    targetId: v.id('tabGroups'),
  },
  handler: async (ctx, { sourceId, targetId }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    const userId = identity.subject;

    // Merging a group into itself would delete it under its own categories.
    if (sourceId === targetId) throw new Error('Cannot merge a tab group into itself');
    const source = await ctx.db.get(sourceId);
    const target = await ctx.db.get(targetId);
    if (!source || source.userId !== userId) throw new Error('Source group not found');
    if (!target || target.userId !== userId) throw new Error('Target group not found');

    const allCats = await ctx.db
      .query('categories')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect();
    const targetCats = allCats.filter((c) => c.groupId === targetId);
    let maxOrder = targetCats.reduce((max, c) => Math.max(max, c.order), 0);

    const sourceCats = allCats.filter((c) => c.groupId === sourceId);
    for (const cat of sourceCats) {
      maxOrder += 1;
      await ctx.db.patch(cat._id, { groupId: targetId, order: maxOrder });
    }

    await ctx.db.delete(sourceId);
    await bumpUserWatermark(ctx, userId);
  },
});

export const createWithCategories = mutation({
  args: {
    name: v.string(),
    categoryIds: v.array(v.id('categories')),
    order: v.optional(v.float64()),
  },
  handler: async (ctx, { name, categoryIds, order }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    validateName(name, 'Tab group name');
    validateOrder(order);
    const userId = identity.subject;
    const groupCount = (await ctx.db
      .query('tabGroups')
      .withIndex('by_user_order', (q) => q.eq('userId', userId))
      .take(MAX_TAB_GROUPS_PER_USER)).length;
    if (groupCount >= MAX_TAB_GROUPS_PER_USER) throw new Error('Tab group limit reached');

    // Compute order: use an explicit layout order when splitting out of an
    // existing tab group, otherwise use the grouped categories' position.
    let groupOrder = order ?? 0;
    for (const catId of categoryIds) {
      const cat = await ctx.db.get(catId);
      if (!cat || cat.userId !== userId) {
        throw new Error('Category not found');
      }
      if (order === undefined && (groupOrder === 0 || cat.order < groupOrder)) {
        groupOrder = cat.order;
      }
    }

    const groupId = await ctx.db.insert('tabGroups', {
      name,
      order: groupOrder,
      userId,
    });

    // Assign categories to the group with tab ordering
    for (let i = 0; i < categoryIds.length; i++) {
      await ctx.db.patch(categoryIds[i], { groupId, order: i + 1 });
    }

    await bumpUserWatermark(ctx, userId);
    return groupId;
  },
});
