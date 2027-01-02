import { runAuthenticatedRequest } from './api';
import type { Bookmark, Category } from './types';

interface TabGroup {
  _id: string;
  name: string;
  order: number;
}

export async function fetchCategories(): Promise<Category[]> {
  const [categories, tabGroups] = await runAuthenticatedRequest((client) => Promise.all([
    client.query('categories:list' as any, {}) as Promise<Category[]>,
    client.query('tabGroups:list' as any, {}) as Promise<TabGroup[]>,
  ]));

  return orderCategories(categories, tabGroups);
}

export async function fetchBookmarks(): Promise<Bookmark[]> {
  return await runAuthenticatedRequest(
    (client) => client.query('bookmarks:listAll' as any, {}) as Promise<Bookmark[]>,
  );
}

/** The app's visual order: a tab group's categories sit together at the group's position. */
function orderCategories(categories: Category[], tabGroups: TabGroup[]): Category[] {
  const groupMap = new Map<string, { order: number; categories: Category[] }>();
  for (const group of tabGroups) {
    groupMap.set(group._id, { order: group.order, categories: [] });
  }

  const ungrouped: Category[] = [];
  for (const category of categories) {
    if (category.groupId && groupMap.has(category.groupId)) {
      groupMap.get(category.groupId)!.categories.push(category);
    } else {
      ungrouped.push(category);
    }
  }

  for (const group of groupMap.values()) {
    group.categories.sort((a, b) => a.order - b.order);
  }

  const ordered = [
    ...ungrouped.map((category) => ({ order: category.order, categories: [category] })),
    ...Array.from(groupMap.values())
      .filter((group) => group.categories.length > 0)
      .map((group) => ({ order: group.order, categories: group.categories })),
  ];

  return ordered.sort((a, b) => a.order - b.order).flatMap((item) => item.categories);
}
