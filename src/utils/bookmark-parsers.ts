import type { Bookmark, Category } from '../types';
import { clampText, MAX_NAME_LENGTH, MAX_TITLE_LENGTH, MAX_URL_LENGTH, normalizeWebUrl, type ImportAdjustments } from './web-url';
import type { BackupTabGroup } from './library-backup';

type Format = 'netscape-html' | 'json' | 'unknown';
const MAX_ICON_LENGTH = 50_000; // Convex bookmark iconPath limit, including the data URI header.
const EMBEDDED_ICON_HEADER = /^data:image\/(?:png|jpeg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon|svg\+xml)(?:;charset=utf-8)?(;base64)?,/i;

function embeddedIcon(value: string | null): string | null {
  if (!value || value.length > MAX_ICON_LENGTH) return null;
  const header = value.match(EMBEDDED_ICON_HEADER);
  if (!header || header[0].length === value.length) return null;
  const payload = value.slice(header[0].length);
  try {
    if (header[1] && !atob(payload).length) return null;
  } catch {
    return null;
  }
  return 'data:' + value.slice(5);
}

export function detectFormat(content: string): Format {
  const trimmed = content.trimStart();
  if (
    trimmed.startsWith('<!DOCTYPE NETSCAPE-Bookmark-file-1>') ||
    trimmed.toUpperCase().startsWith('<DL')
  ) {
    return 'netscape-html';
  }
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    return 'json';
  }
  return 'unknown';
}

/**
 * Parse Netscape HTML bookmark export format.
 * Used by Chrome, Firefox, Safari, Edge ("Export bookmarks" feature).
 */
export function parseNetscapeHTML(html: string): { categories: Category[]; oversizedImages: number } & ImportAdjustments {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  let oversizedImages = 0;
  let skipped = 0;
  let truncated = 0;

  const categories: Category[] = [];
  const orphanBookmarks: Bookmark[] = [];

  function limit(value: string, max: number): string {
    const clamped = clampText(value, max);
    if (clamped.length < value.trim().length) truncated++;
    return clamped;
  }

  function processFolder(dl: Element, folderName: string | null): void {
    const children = dl.children;
    let currentBookmarks: Bookmark[] = [];
    let currentFolderName = folderName;

    for (let i = 0; i < children.length; i++) {
      const dt = children[i];
      if (dt.tagName !== 'DT') continue;

      const h3 = dt.querySelector(':scope > H3');
      if (h3) {
        // This DT contains a folder — flush any pending bookmarks first
        if (currentBookmarks.length > 0 && currentFolderName) {
          addCategory(currentFolderName, currentBookmarks);
          currentBookmarks = [];
        }

        const subFolderName = cleanFolderName(h3.textContent?.trim() || 'Untitled');
        const subDl = dt.querySelector(':scope > DL');
        if (subDl) {
          processFolder(subDl, subFolderName);
        }
        continue;
      }

      const anchor = dt.querySelector(':scope > A');
      if (anchor) {
        const href = normalizeWebUrl(anchor.getAttribute('HREF') || anchor.getAttribute('href') || '');
        if (!href) {
          skipped++;
          continue;
        }

        const title = limit(anchor.textContent?.trim() || '', MAX_TITLE_LENGTH);
        const rawIcon = anchor.getAttribute('ICON');
        if (rawIcon && rawIcon.length > MAX_ICON_LENGTH && EMBEDDED_ICON_HEADER.test(rawIcon)) oversizedImages++;
        const iconPath = embeddedIcon(rawIcon);
        const bookmark: Bookmark = {
          id: 'b' + Date.now() + Math.random().toString(36).slice(2, 6),
          title: title || limit(href, MAX_TITLE_LENGTH),
          url: href,
          iconPath,
          ...(iconPath && { importedFavicon: true }),
        };

        if (currentFolderName) {
          currentBookmarks.push(bookmark);
        } else {
          orphanBookmarks.push(bookmark);
        }
      }
    }

    // Flush remaining bookmarks for this folder
    if (currentBookmarks.length > 0 && currentFolderName) {
      addCategory(currentFolderName, currentBookmarks);
    }
  }

  function addCategory(name: string, bookmarks: Bookmark[]): void {
    // Merge into existing category if same name
    const existing = categories.find((c) => c.name === name);
    if (existing) {
      for (const bookmark of bookmarks) existing.bookmarks.push(bookmark);
    } else {
      categories.push({
        id: 'c' + Date.now() + Math.random().toString(36).slice(2, 6),
        name,
        bookmarks,
      });
    }
  }

  function cleanFolderName(name: string): string {
    // Normalize common browser folder names
    const map: Record<string, string> = {
      'bookmarks bar': 'Bookmarks Bar',
      'bookmarks toolbar': 'Bookmarks Bar',
      'favourites bar': 'Favorites Bar',
      'other bookmarks': 'Other Bookmarks',
      'other favourites': 'Other Favorites',
    };
    // Own keys only: a folder named "constructor" must not hit Object.prototype.
    const key = name.toLowerCase();
    return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : name;
  }

  // Find the root <DL> — usually the first one
  const rootDl = doc.querySelector('DL');
  if (rootDl) {
    processFolder(rootDl, null);
  }

  // Orphan bookmarks go into "Imported" category
  if (orphanBookmarks.length > 0) {
    addCategory('Imported', orphanBookmarks);
  }

  // Cut names only now, so folders that share a long prefix stay apart.
  for (const category of categories) category.name = limit(category.name, MAX_NAME_LENGTH);

  return { categories, oversizedImages, skipped, truncated };
}

/**
 * Parse JSON bookmark export (Brute Bookmarks native format).
 * Validates the structure matches Category[]. Links that aren't http(s) or
 * are too long are skipped (counted, not fatal), and over-long names and
 * titles are cut to the server's limits.
 */
/** Tab groups from a version 2 backup; malformed entries are left out. */
function parseTabGroups(value: unknown): BackupTabGroup[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((g): g is BackupTabGroup =>
      !!g && typeof g.id === 'string' && typeof g.name === 'string' &&
      typeof g.order === 'number' && Number.isFinite(g.order))
    .map((g) => ({ id: g.id, name: g.name.slice(0, MAX_NAME_LENGTH), order: g.order }));
}

export function parseJSON(content: string): { categories: Category[]; tabGroups: BackupTabGroup[]; oversizedImages: number } & ImportAdjustments {
  const parsed = JSON.parse(content);
  let oversizedImages = 0;
  let skipped = 0;
  let truncated = 0;

  // A version 2 backup wraps the categories with their tab groups (#57);
  // older backups are the bare array.
  const isBackup = !!parsed && !Array.isArray(parsed) && parsed.version === 2 && Array.isArray(parsed.categories);
  const data = isBackup ? parsed.categories : parsed;
  const tabGroups = isBackup ? parseTabGroups(parsed.tabGroups) : [];

  if (!Array.isArray(data)) {
    throw new Error('Expected an array of categories');
  }

  // Validate structure, URL schemes, and field lengths
  for (const cat of data) {
    if (typeof cat.name !== 'string' || !Array.isArray(cat.bookmarks)) {
      throw new Error('Invalid category structure');
    }
    if (cat.name.length > MAX_NAME_LENGTH) {
      cat.name = cat.name.slice(0, MAX_NAME_LENGTH);
      truncated++;
    }

    for (const b of cat.bookmarks) {
      if (typeof b.title !== 'string' || typeof b.url !== 'string') {
        throw new Error('Invalid bookmark structure');
      }
    }
    const kept = [];
    for (const b of cat.bookmarks) {
      const url = normalizeWebUrl(b.url);
      if (!url) {
        skipped++;
        continue;
      }
      b.url = url;
      kept.push(b);
      if (b.title.length > MAX_TITLE_LENGTH) {
        b.title = b.title.slice(0, MAX_TITLE_LENGTH);
        truncated++;
      }
      if (b.iconPath !== undefined && b.iconPath !== null) {
        if (typeof b.iconPath !== 'string') {
          b.iconPath = null;
        } else if (/^data:/i.test(b.iconPath)) {
          if (b.iconPath.length > MAX_ICON_LENGTH && EMBEDDED_ICON_HEADER.test(b.iconPath)) oversizedImages++;
          b.iconPath = embeddedIcon(b.iconPath);
        } else if (b.iconPath.length > MAX_URL_LENGTH || !/^https?:\/\//i.test(b.iconPath)) {
          b.iconPath = null;
        }
      }
      if (b.importedFavicon !== true || !b.iconPath?.startsWith('data:')) delete b.importedFavicon;
    }
    cat.bookmarks = kept;
  }

  for (const cat of data) {
    if (cat.groupId !== undefined && typeof cat.groupId !== 'string') delete cat.groupId;
    if (cat.order !== undefined && (typeof cat.order !== 'number' || !Number.isFinite(cat.order))) delete cat.order;
  }

  return { categories: data as Category[], tabGroups, oversizedImages, skipped, truncated };
}
