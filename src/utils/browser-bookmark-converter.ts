import type { Category } from '../types';
import type { BookmarkTreeNode } from './extension-bridge';
import { clampText, MAX_NAME_LENGTH, MAX_TITLE_LENGTH, normalizeWebUrl, type ImportAdjustments } from './web-url';

function cleanFolderName(name: string): string {
  const map: Record<string, string> = {
    'bookmarks bar': 'Bookmarks Bar',
    'bookmark bar': 'Bookmarks Bar',
    'bookmarks toolbar': 'Bookmarks Bar',
    'favourites bar': 'Favorites Bar',
    'other bookmarks': 'Other Bookmarks',
    'other favourites': 'Other Favorites',
  };
  // Own keys only: a folder named "constructor" must not hit Object.prototype.
  const key = name.toLowerCase();
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : name;
}

function generateId(prefix: string): string {
  return prefix + Date.now() + Math.random().toString(36).slice(2, 6);
}

export function convertBrowserBookmarks(tree: BookmarkTreeNode[]): { categories: Category[] } & ImportAdjustments {
  const categories: Category[] = [];
  let skipped = 0;
  let truncated = 0;

  function limit(value: string, max: number): string {
    const clamped = clampText(value, max);
    if (clamped.length < value.trim().length) truncated++;
    return clamped;
  }

  function addCategory(name: string, bookmarks: { title: string; url: string }[]): void {
    const existing = categories.find((c) => c.name === name);
    if (existing) {
      for (const b of bookmarks) {
        existing.bookmarks.push({
          id: generateId('b'),
          title: b.title,
          url: b.url,
          iconPath: null,
        });
      }
    } else {
      categories.push({
        id: generateId('c'),
        name,
        bookmarks: bookmarks.map((b) => ({
          id: generateId('b'),
          title: b.title,
          url: b.url,
          iconPath: null,
        })),
      });
    }
  }

  function processNode(node: BookmarkTreeNode, folderName: string | null): void {
    if (node.url) {
      const url = normalizeWebUrl(node.url);
      if (!url) {
        skipped++;
      } else if (folderName) {
        addCategory(folderName, [{ title: limit(node.title || url, MAX_TITLE_LENGTH), url }]);
      }
      return;
    }

    if (!node.children) return;

    const resolvedName = node.title ? cleanFolderName(node.title) : folderName;

    // Collect direct bookmark children
    const directBookmarks: { title: string; url: string }[] = [];
    const subFolders: BookmarkTreeNode[] = [];

    for (const child of node.children) {
      if (child.url) {
        const url = normalizeWebUrl(child.url);
        if (url) directBookmarks.push({ title: limit(child.title || url, MAX_TITLE_LENGTH), url });
        else skipped++;
      } else {
        subFolders.push(child);
      }
    }

    // Add direct bookmarks under this folder
    if (directBookmarks.length > 0 && resolvedName) {
      addCategory(resolvedName, directBookmarks);
    }

    // Recurse into sub-folders
    for (const folder of subFolders) {
      processNode(folder, folder.title ? cleanFolderName(folder.title) : resolvedName);
    }
  }

  // Chrome tree: root[0].children = ["Bookmarks Bar", "Other Bookmarks", "Mobile Bookmarks"]
  // Firefox tree: root[0].children = ["Bookmarks Toolbar", "Bookmarks Menu", "Other Bookmarks"]
  for (const root of tree) {
    if (root.children) {
      for (const topLevel of root.children) {
        processNode(topLevel, topLevel.title ? cleanFolderName(topLevel.title) : null);
      }
    }
  }

  // Any orphan bookmarks at root level
  const orphans: { title: string; url: string }[] = [];
  for (const root of tree) {
    if (!root.url) continue;
    const url = normalizeWebUrl(root.url);
    if (url) orphans.push({ title: limit(root.title || url, MAX_TITLE_LENGTH), url });
    else skipped++;
  }
  if (orphans.length > 0) {
    addCategory('Imported', orphans);
  }

  // Cut names only now, so folders that share a long prefix stay apart.
  for (const category of categories) category.name = limit(category.name, MAX_NAME_LENGTH);

  return { categories, skipped, truncated };
}
