import type { Category, TabGroup } from '../types';

/** A tab group as stored in a backup: its categories carry its id as groupId. */
export interface BackupTabGroup {
  id: string;
  name: string;
  order: number;
}

/**
 * Backup file format since #57. Older backups are a bare array of
 * categories, which imports still accept.
 */
export interface LibraryBackup {
  version: 2;
  categories: Category[];
  tabGroups: BackupTabGroup[];
}

export function makeBackup(categories: Category[], tabGroups: Pick<TabGroup, 'id' | 'name' | 'order'>[]): LibraryBackup {
  return {
    version: 2,
    categories,
    tabGroups: tabGroups.map(({ id, name, order }) => ({ id, name, order })),
  };
}

/** One imported tab group, in display order. `key` matches its categories' groupId. */
export interface ImportGroup {
  key: string;
  name: string;
}

/**
 * Imported categories in the order the library showed them, top-level items
 * (ungrouped categories and tab groups) first by their shared order, then
 * each group's categories by their own order. A category whose group is not
 * in the backup imports ungrouped, and a group with no categories is dropped.
 */
export interface ImportPlan {
  categories: Category[];
  groups: ImportGroup[];
}

export function planImport(categories: Category[], tabGroups: BackupTabGroup[] = []): ImportPlan {
  const groupsById = new Map(tabGroups.map((g) => [g.id, g]));
  const members = new Map<string, Category[]>();
  const top: { order: number; index: number; category?: Category; groupId?: string }[] = [];

  categories.forEach((category, index) => {
    const groupId = category.groupId && groupsById.has(category.groupId) ? category.groupId : undefined;
    if (!groupId) {
      top.push({ order: category.order ?? 0, index, category: { ...category, groupId: undefined } });
      return;
    }
    if (!members.has(groupId)) {
      members.set(groupId, []);
      top.push({ order: groupsById.get(groupId)!.order, index, groupId });
    }
    members.get(groupId)!.push(category);
  });

  // Ties keep the file's order, like the stable sort the app renders with.
  top.sort((a, b) => a.order - b.order || a.index - b.index);

  const plan: ImportPlan = { categories: [], groups: [] };
  for (const item of top) {
    if (item.category) {
      plan.categories.push(item.category);
      continue;
    }
    const group = groupsById.get(item.groupId!)!;
    plan.groups.push({ key: group.id, name: group.name });
    const inGroup = members.get(group.id)!
      .map((category, index) => ({ category, index }))
      .sort((a, b) => (a.category.order ?? 0) - (b.category.order ?? 0) || a.index - b.index);
    for (const { category } of inGroup) plan.categories.push({ ...category, groupId: group.id });
  }
  return plan;
}

/** The highest order among top-level items: ungrouped categories and tab groups. */
export function maxTopLevelOrder(categories: Pick<Category, 'order' | 'groupId'>[], tabGroups: { order: number }[]): number {
  let max = 0;
  for (const c of categories) if (!c.groupId) max = Math.max(max, c.order ?? 0);
  for (const g of tabGroups) max = Math.max(max, g.order);
  return max;
}

/**
 * Give an import plan its final orders, placed after `base`: each ungrouped
 * category and each group takes the next top-level order, and a group's
 * categories are numbered from 1 inside it.
 */
export function assignImportOrders(plan: ImportPlan, base: number): {
  categories: Category[];
  groupOrders: Map<string, number>;
} {
  const groupOrders = new Map<string, number>();
  const inGroup = new Map<string, number>();
  let next = base;
  const categories = plan.categories.map((category) => {
    if (!category.groupId) return { ...category, order: ++next };
    if (!groupOrders.has(category.groupId)) groupOrders.set(category.groupId, ++next);
    const position = (inGroup.get(category.groupId) ?? 0) + 1;
    inGroup.set(category.groupId, position);
    return { ...category, order: position };
  });
  return { categories, groupOrders };
}
