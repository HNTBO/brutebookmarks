import type { Bookmark, Category, TabGroup, LayoutItem, UserPreferences } from '../types';
import { clampText, isWebUrl, MAX_NAME_LENGTH, MAX_TITLE_LENGTH, normalizeWebUrl, WEB_URL_ERROR } from '../utils/web-url';
import { sameBookmarkIcon } from '../shared/bookmark-icon';
import { getConvexClient, stopConvexAuth } from './convex-client';
import { api } from '../../convex/_generated/api';
import { ConvexError, getConvexSize } from 'convex/values';
import type { ConvexClient } from 'convex/browser';
import { IMPORT_CAPACITY, validateSyncImportCount } from '../shared/import-capacity';
import type { Doc, Id } from '../../convex/_generated/dataModel';
import { DEFAULT_LAYOUT } from './defaults';
import { styledConfirm, styledAlert } from '../components/modals/confirm-modal';
import { getAppMode } from './local-storage';
import { maybeCountLocalUser } from './local-usage-counter';
import { pushUndo, isUndoing, runInUndoGroup, discardGroupEntries, forgetCurrentReplay, clearUndoHistory } from '../features/undo';
import { buildSnapshotDigest } from '../utils/snapshot-watermark';
import { assignImportOrders, maxTopLevelOrder, planImport, type BackupTabGroup } from '../utils/library-backup';
import type { SnapshotCacheMeta, StartupWatermark } from '../utils/snapshot-watermark';

const SPEED_DIAL_DATA_KEY = 'speedDialData';
const SPEED_DIAL_GROUPS_KEY = 'speedDialTabGroups';
const SPEED_DIAL_SNAPSHOT_META_KEY = 'speedDialSnapshotMeta';
/** A local-mode library set aside while this device uses an account. */
const LOCAL_LIBRARY_KEY = 'speedDialLocalLibrary';

// --- State ---
let _categories: Category[] = [];
let lastLibrarySnapshot: string | null = null;
// The stored tab groups as this tab last wrote or read them (#59).
let lastGroupsSnapshot: string | null = null;
let _layoutItems: LayoutItem[] = [];
let _tabGroups: TabGroup[] = [];
let _localTabGroups: { id: string; name: string; order: number }[] = [];
let _renderCallback: (() => void) | null = null;
let _convexActive = false;
let _unsubscribes: (() => void)[] = [];
let _convexHydrated = false;
let _snapshotMeta: SnapshotCacheMeta | null = null;
let _currentWatermark: { revision: number; updatedAt: number } | null = null;
/** Increments per Convex session; callbacks of older sessions are ignored. */
let _convexSession = 0;
/** Signed-in account whose data the sync cache holds. */
let _cacheOwnerId: string | null = null;

/** Get Convex client or throw if not initialized. Use in mutation helpers. */
function requireConvexClient() {
  const client = getConvexClient();
  if (!client) throw new Error('[Store] Convex client not initialized');
  return client;
}

// Raw Convex subscription data
let _rawCategories: Doc<'categories'>[] | null = null;
let _rawBookmarks: Doc<'bookmarks'>[] | null = null;
let _rawTabGroups: Doc<'tabGroups'>[] | null = null;
let _migrationChecked = false;

// --- Preferences sync ---
let _prefsCallback: ((prefs: UserPreferences) => void) | null = null;
let _prefsCollector: (() => UserPreferences) | null = null;
let _prefsSaveTimer: ReturnType<typeof setTimeout> | null = null;
let _applyingFromConvex = false; // guard against save loops
let _pendingLocalPrefs: UserPreferences | null = null;
let _pendingLocalPrefsExpiresAt = 0;
let _deferredLocalSaveTimer: ReturnType<typeof setTimeout> | null = null;

const PENDING_PREFS_STALE_MS = 10000;

// --- Public getters ---
export function getCategories(): Category[] {
  return _categories;
}

export function getLayoutItems(): LayoutItem[] {
  return _layoutItems;
}

export function getTabGroups(): TabGroup[] {
  return _tabGroups;
}

export function isConvexMode(): boolean {
  return _convexActive;
}

export function hasConvexHydrated(): boolean {
  return _convexHydrated;
}

export function getSnapshotCacheMeta(): SnapshotCacheMeta | null {
  return _snapshotMeta;
}

export function setSyncWatermark(watermark: StartupWatermark): void {
  if (watermark.source !== 'watermark') return;
  _currentWatermark = {
    revision: watermark.revision,
    updatedAt: watermark.updatedAt,
  };
}

// --- Render callback ---
export function setRenderCallback(cb: () => void): void {
  _renderCallback = cb;
}

export function rerender(): void {
  if (_renderCallback) _renderCallback();
}

// --- Rebuild layout from local data (mirrors Convex rebuild logic) ---
function buildLocalLayout(categories: Category[]) {
  const groupMap = new Map<string, TabGroup>();
  for (const g of _localTabGroups) {
    groupMap.set(g.id, {
      id: g.id,
      name: g.name,
      order: g.order,
      categories: [],
    });
  }

  // Assign categories to their groups
  for (const cat of categories) {
    if (cat.groupId && groupMap.has(cat.groupId)) {
      groupMap.get(cat.groupId)!.categories.push(cat);
    }
  }

  for (const group of groupMap.values()) {
    group.categories.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  // Build layout by iterating categories in order, emitting each group
  // at the position of its first member (preserves visual position).
  const groupsEmitted = new Set<string>();
  const items: LayoutItem[] = [];
  for (const cat of categories) {
    if (cat.groupId && groupMap.has(cat.groupId)) {
      if (!groupsEmitted.has(cat.groupId)) {
        groupsEmitted.add(cat.groupId);
        const group = groupMap.get(cat.groupId)!;
        if (group.categories.length > 0) {
          items.push({ type: 'tabGroup', group });
        }
      }
    } else {
      items.push({ type: 'category', category: cat });
    }
  }

  const layoutItems = items.sort((a, b) => {
    const orderA = a.type === 'category' ? (a.category.order ?? 0) : a.group.order;
    const orderB = b.type === 'category' ? (b.category.order ?? 0) : b.group.order;
    return orderA - orderB;
  });

  const tabGroups = Array.from(groupMap.values()).sort((a, b) => a.order - b.order);
  return { layoutItems, tabGroups };
}

function rebuildLocalLayout(): void {
  const layout = buildLocalLayout(_categories);
  _layoutItems = layout.layoutItems;
  _tabGroups = layout.tabGroups;
}

// --- Legacy compat (used by category-modal delete) ---
export function setCategories(data: Category[]): void {
  _categories = data;
}

function parseSnapshotMeta(raw: string | null): SnapshotCacheMeta | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SnapshotCacheMeta>;
    if (
      parsed &&
      parsed.version === 1 &&
      typeof parsed.cachedAt === 'number' &&
      typeof parsed.snapshotDigest === 'string'
    ) {
      const meta: SnapshotCacheMeta = {
        version: 1,
        cachedAt: parsed.cachedAt,
        snapshotDigest: parsed.snapshotDigest,
      };
      if (typeof parsed.watermarkRevision === 'number') {
        meta.watermarkRevision = parsed.watermarkRevision;
      }
      if (typeof parsed.watermarkUpdatedAt === 'number') {
        meta.watermarkUpdatedAt = parsed.watermarkUpdatedAt;
      }
      if (typeof parsed.ownerId === 'string' && parsed.ownerId) {
        meta.ownerId = parsed.ownerId;
      }
      return meta;
    }
    return null;
  } catch {
    return null;
  }
}

function persistLibrary(categories: Category[]): void {
  const serialized = JSON.stringify(categories);
  localStorage.setItem(SPEED_DIAL_DATA_KEY, serialized);
  lastLibrarySnapshot = serialized;
}

function writeSnapshotCache(): void {
  // An account library is cached only while the browser is still in sync
  // mode: another tab may have switched to local mode and restored its
  // library under the same keys.
  if (_convexActive && getAppMode() !== 'sync') return;
  persistLibrary(_categories);
  const groups = JSON.stringify(_localTabGroups);
  localStorage.setItem(SPEED_DIAL_GROUPS_KEY, groups);
  lastGroupsSnapshot = groups;
  // While sign-in is open after the local library was set aside, local edits
  // still happen here: keep the set-aside copy in step so none is lost.
  if (_localHandOff && !_convexActive) {
    const aside = readSetAsideLocalLibrary();
    if (aside) writeSetAsideLocalLibrary({ ...aside, categories: _categories, tabGroups: _localTabGroups, savedAt: Date.now() });
  }

  const meta: SnapshotCacheMeta = {
    version: 1,
    cachedAt: Date.now(),
    snapshotDigest: buildSnapshotDigest(_categories, _localTabGroups),
  };
  if (_currentWatermark) {
    meta.watermarkRevision = _currentWatermark.revision;
    meta.watermarkUpdatedAt = _currentWatermark.updatedAt;
  }
  if (_convexActive && _cacheOwnerId) {
    meta.ownerId = _cacheOwnerId;
  }
  localStorage.setItem(SPEED_DIAL_SNAPSHOT_META_KEY, JSON.stringify(meta));
  _snapshotMeta = meta;
}

// --- Account data vs device data ---
//
// speedDialData holds either the local-mode library (device data) or, in sync
// mode, a cache of the signed-in account's library (account data). Account
// data is tagged with its owner and removed on sign-out. A local library is
// set aside under its own key while the device uses an account, so the cache
// never overwrites it and is never mistaken for it.

interface SetAsideLocalLibrary {
  version: 1;
  categories: Category[];
  tabGroups: { id: string; name: string; order: number }[];
  savedAt: number;
  /** The user chose to keep these bookmarks out of their account. */
  keptSeparate?: boolean;
}

function readSetAsideLocalLibrary(): SetAsideLocalLibrary | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_LIBRARY_KEY) || 'null') as Partial<SetAsideLocalLibrary> | null;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.categories)) return null;
    return {
      version: 1,
      categories: parsed.categories,
      tabGroups: Array.isArray(parsed.tabGroups) ? parsed.tabGroups : [],
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0,
      keptSeparate: parsed.keptSeparate === true,
    };
  } catch {
    return null;
  }
}

function writeSetAsideLocalLibrary(library: SetAsideLocalLibrary): void {
  localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(library));
}

function readStoredArray<T>(key: string): T[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function countBookmarks(categories: Category[]): number {
  return categories.reduce((sum, category) => sum + (Array.isArray(category.bookmarks) ? category.bookmarks.length : 0), 0);
}

/**
 * Before a local-mode user signs in, keep their local library under its own
 * key. The account's cache will take over speedDialData.
 */
export function setAsideLocalLibrary(): void {
  if (getAppMode() !== 'local') return;
  const categories = readStoredArray<Category>(SPEED_DIAL_DATA_KEY);
  if (categories.length === 0) return;
  writeSetAsideLocalLibrary({
    version: 1,
    categories,
    tabGroups: readStoredArray(SPEED_DIAL_GROUPS_KEY),
    savedAt: Date.now(),
  });
}

/**
 * Entering local mode: bring back the local library that was set aside, or,
 * when the stored data belongs to an account, start from an empty library
 * rather than adopting that account's bookmarks.
 */
export function restoreLocalLibrary(): void {
  const aside = readSetAsideLocalLibrary();
  if (aside) {
    persistLibrary(aside.categories);
    lastGroupsSnapshot = JSON.stringify(aside.tabGroups);
    localStorage.setItem(SPEED_DIAL_GROUPS_KEY, lastGroupsSnapshot);
    localStorage.removeItem(SPEED_DIAL_SNAPSHOT_META_KEY);
    localStorage.removeItem(LOCAL_LIBRARY_KEY);
    _categories = aside.categories;
    _localTabGroups = aside.tabGroups;
    _snapshotMeta = null;
    clearUndoHistory();
    rebuildLocalLayout();
    rerender();
    return;
  }
  if (_snapshotMeta?.ownerId) clearSyncCache();
}

/**
 * Remove the cached account library from this browser (sign-out, or a
 * different account signing in). The set-aside local library is device data
 * and stays.
 */
export function clearSyncCache(): void {
  if (_localStorageTimer) {
    clearTimeout(_localStorageTimer);
    _localStorageTimer = null;
  }
  localStorage.removeItem(SPEED_DIAL_DATA_KEY);
  localStorage.removeItem(SPEED_DIAL_GROUPS_KEY);
  localStorage.removeItem(SPEED_DIAL_SNAPSHOT_META_KEY);
  lastLibrarySnapshot = null;
  lastGroupsSnapshot = null;
  _snapshotMeta = null;
  _categories = [];
  _localTabGroups = [];
  rebuildLocalLayout();
  rerender();
}

/**
 * End the current account session in this page: stop its Convex
 * subscriptions (so a late update can't re-cache it), forget its owner and
 * remove its cached library.
 */
export function endAccountSession(): void {
  deactivateConvex();
  _cacheOwnerId = null;
  clearSyncCache();
  clearUndoHistory();
}

let _localHandOff = false;

/**
 * Sign-in from local mode is open (set aside → waiting for Clerk). Local
 * edits made meanwhile also update the set-aside library (#40).
 */
export function setLocalHandOff(active: boolean): void {
  _localHandOff = active;
}

/** Owner of the cached account library, if it records one. */
export function getSyncCacheOwner(): string | null {
  return _snapshotMeta?.ownerId ?? null;
}

/**
 * Record which account the sync cache belongs to. A cache written for a
 * different account is removed first, so it is never shown or merged.
 */
export function setCacheOwner(userId: string): void {
  // Another tab may have stored a different account's cache since this page
  // loaded: judge ownership on what is stored now.
  _snapshotMeta = parseSnapshotMeta(localStorage.getItem(SPEED_DIAL_SNAPSHOT_META_KEY));
  const owner = getSyncCacheOwner();
  // A cache from another account is removed. So is an account cache with no
  // recorded owner (written by an older version): it could belong to anyone,
  // so it is never shown; the live data replaces it (#40).
  const unowned = !owner && getAppMode() === 'sync' && localStorage.getItem(SPEED_DIAL_DATA_KEY) !== null;
  if ((owner && owner !== userId) || unowned) clearSyncCache();
  // The owner is confirmed: the cached library may now be loaded and shown,
  // unless live data has already replaced it.
  if (_cacheOwnerId !== userId && !_convexHydrated && getAppMode() === 'sync') loadStoredLibrary();
  _cacheOwnerId = userId;
}

function scheduleDeferredLocalSnapshotWrite(): void {
  if (_deferredLocalSaveTimer) clearTimeout(_deferredLocalSaveTimer);
  _deferredLocalSaveTimer = setTimeout(() => {
    _deferredLocalSaveTimer = null;
    writeSnapshotCache();
  }, 120);
}

function normalizeLocalLayoutItems(items: LayoutItem[]): void {
  const categoriesById = new Map(_categories.map((category) => [category.id, category]));
  const groupsById = new Map(_localTabGroups.map((group) => [group.id, group]));
  const seenGroupIds = new Set<string>();
  let layoutOrder = 1;

  for (const item of items) {
    if (item.type === 'category') {
      const category = categoriesById.get(item.category.id);
      if (category) {
        category.order = layoutOrder++;
      }
      continue;
    }

    const group = groupsById.get(item.group.id);
    if (group) {
      group.order = layoutOrder++;
      seenGroupIds.add(group.id);
    }

    let tabOrder = 1;
    for (const category of item.group.categories) {
      const storedCategory = categoriesById.get(category.id);
      if (!storedCategory) continue;
      storedCategory.groupId = item.group.id;
      storedCategory.order = tabOrder++;
    }
  }

  for (const group of _localTabGroups) {
    if (!seenGroupIds.has(group.id)) {
      group.order = layoutOrder++;
    }
  }
}

function applyLocalLayoutOrderChange(): void {
  rebuildLocalLayout();
  rerender();
  scheduleDeferredLocalSnapshotWrite();
}

export function flushDeferredLocalPersistence(): void {
  if (_deferredLocalSaveTimer) {
    clearTimeout(_deferredLocalSaveTimer);
    _deferredLocalSaveTimer = null;
    writeSnapshotCache();
  }
}

export function reorderLocalLayoutItem(
  kind: 'category' | 'tabGroup',
  id: string,
  targetIndex: number,
): void {
  if (_convexActive) return;

  const items = [..._layoutItems];
  const sourceIndex = items.findIndex((item) => {
    const itemId = item.type === 'category' ? item.category.id : item.group.id;
    return item.type === kind && itemId === id;
  });
  if (sourceIndex === -1) return;

  const [dragged] = items.splice(sourceIndex, 1);
  const clampedTarget = Math.max(0, Math.min(targetIndex, items.length));
  items.splice(clampedTarget, 0, dragged);

  normalizeLocalLayoutItems(items);
  applyLocalLayoutOrderChange();
}

export function moveLocalCategoryToLayout(categoryId: string, targetIndex: number): void {
  if (_convexActive) return;

  const category = _categories.find((item) => item.id === categoryId);
  if (!category) return;

  category.groupId = undefined;

  const items: LayoutItem[] = [];
  for (const item of _layoutItems) {
    if (item.type !== 'tabGroup') {
      items.push(item);
      continue;
    }

    const remainingCategories = item.group.categories.filter((entry) => entry.id !== categoryId);
    if (remainingCategories.length === item.group.categories.length) {
      items.push(item);
      continue;
    }
    if (remainingCategories.length === 0) {
      continue;
    }
    items.push({
      type: 'tabGroup',
      group: {
        ...item.group,
        categories: remainingCategories,
      },
    });
  }
  const clampedTarget = Math.max(0, Math.min(targetIndex, items.length));
  items.splice(clampedTarget, 0, { type: 'category', category });

  normalizeLocalLayoutItems(items);
  applyLocalLayoutOrderChange();
}

// --- Initialize from localStorage cache (instant render before Convex arrives) ---
/**
 * A new ID for local-mode data. Date.now() IDs collided when several items were
 * created in the same millisecond (seeding, undo, imports), and edits then hit
 * the wrong item.
 */
export function newLocalId(prefix: 'b' | 'c' | 'g'): string {
  return prefix + crypto.randomUUID();
}

/**
 * Re-ID local categories and bookmarks whose IDs repeat (older seeds and bulk
 * creates saved duplicates). The first item keeps its ID. Returns true when
 * anything changed.
 */
export function repairDuplicateLocalIds(categories: Category[]): boolean {
  let changed = false;
  const categoryIds = new Set<string>();
  const bookmarkIds = new Set<string>();
  for (const category of categories) {
    if (!category || typeof category !== 'object') continue;
    if (typeof category.id !== 'string' || !category.id || categoryIds.has(category.id)) {
      category.id = newLocalId('c');
      changed = true;
    }
    categoryIds.add(category.id);
    if (!Array.isArray(category.bookmarks)) continue;
    for (const bookmark of category.bookmarks) {
      if (!bookmark || typeof bookmark !== 'object') continue;
      if (typeof bookmark.id !== 'string' || !bookmark.id || bookmarkIds.has(bookmark.id)) {
        bookmark.id = newLocalId('b');
        changed = true;
      }
      bookmarkIds.add(bookmark.id);
    }
  }
  return changed;
}

/**
 * Drop repeated tab group records (same ID). Categories point at a group by ID
 * only, so the first record keeps the ID and its categories; a repeat can't
 * be told apart and is removed. Returns true when anything changed.
 */
function dedupeLocalTabGroups(): boolean {
  const seen = new Set<string>();
  const unique = _localTabGroups.filter((group) => {
    if (!group || typeof group.id !== 'string' || seen.has(group.id)) return false;
    seen.add(group.id);
    return true;
  });
  const changed = unique.length !== _localTabGroups.length;
  _localTabGroups = unique;
  return changed;
}

/** Storage keys of the local library, for cross-tab change detection. */
export const LOCAL_LIBRARY_STORAGE_KEYS: readonly string[] = [SPEED_DIAL_DATA_KEY, SPEED_DIAL_GROUPS_KEY];

/**
 * Another tab saved the local library (#54). Each tab keeps a full copy in
 * memory and saves the whole library, so without this the next save here
 * would silently drop the other tab's changes. Load what was saved instead,
 * and drop this tab's own pending deferred write, which is now older.
 */
export const MISSING_CATEGORY_ERROR = 'That category no longer exists. Pick another one.';
export const MISSING_BOOKMARK_ERROR = 'This bookmark was deleted in another tab, so the changes were not saved. Copy anything you want to keep, then close this form.';

export function reloadLocalLibraryFromStorage(): void {
  if (_convexActive) return;
  if (_deferredLocalSaveTimer) {
    clearTimeout(_deferredLocalSaveTimer);
    _deferredLocalSaveTimer = null;
  }
  const savedData = localStorage.getItem(SPEED_DIAL_DATA_KEY);
  try {
    const parsed = savedData ? JSON.parse(savedData) : [];
    if (Array.isArray(parsed)) _categories = parsed;
  } catch {
    return; // A half-written value: wait for the next event.
  }
  lastLibrarySnapshot = savedData;
  lastGroupsSnapshot = localStorage.getItem(SPEED_DIAL_GROUPS_KEY);
  try {
    const groups = JSON.parse(lastGroupsSnapshot || '[]');
    if (Array.isArray(groups)) _localTabGroups = groups;
  } catch {
    // Keep the groups in memory.
  }
  _snapshotMeta = parseSnapshotMeta(localStorage.getItem(SPEED_DIAL_SNAPSHOT_META_KEY));
  // Undo and redo steps describe the library this tab had. Replaying them now
  // could delete or overwrite what the other tab just saved (#54).
  clearUndoHistory();
  rebuildLocalLayout();
  rerender();
}

export async function initializeData(): Promise<void> {
  _snapshotMeta = parseSnapshotMeta(localStorage.getItem(SPEED_DIAL_SNAPSHOT_META_KEY));
  if (getAppMode() === 'sync') {
    // A cached account library stays in storage until Clerk confirms who is
    // signed in (setCacheOwner), so no render path can show it before then.
    _categories = [];
    _localTabGroups = [];
    lastLibrarySnapshot = localStorage.getItem(SPEED_DIAL_DATA_KEY);
    rebuildLocalLayout();
    return;
  }
  loadStoredLibrary();
}

/** Load the stored library (local data, or a confirmed account's cache) into memory. */
function loadStoredLibrary(): void {
  const savedData = localStorage.getItem(SPEED_DIAL_DATA_KEY);
  lastLibrarySnapshot = savedData;
  // Whether both stored entries were readable; the automatic repair below
  // must never overwrite an entry it couldn't read.
  let storedEntriesReadable = true;
  if (savedData) {
    try {
      const parsed = JSON.parse(savedData);
      _categories = Array.isArray(parsed) ? parsed : [];
      if (!Array.isArray(parsed)) storedEntriesReadable = false;
    } catch {
      _categories = [];
      storedEntriesReadable = false;
    }
  } else {
    _categories = [];
  }
  const savedGroups = localStorage.getItem(SPEED_DIAL_GROUPS_KEY);
  lastGroupsSnapshot = savedGroups;
  if (savedGroups) {
    try {
      const parsed = JSON.parse(savedGroups);
      _localTabGroups = Array.isArray(parsed) ? parsed : [];
      if (!Array.isArray(parsed)) storedEntriesReadable = false;
    } catch {
      _localTabGroups = [];
      storedEntriesReadable = false;
    }
  } else {
    _localTabGroups = [];
  }
  // One-time repair for local libraries saved with duplicate IDs. Synced data
  // uses server IDs, so only local mode is touched.
  if (getAppMode() === 'local') {
    const groupsChanged = dedupeLocalTabGroups();
    if ((repairDuplicateLocalIds(_categories) || groupsChanged) && storedEntriesReadable) {
      try {
        writeSnapshotCache();
      } catch (err) {
        // A full storage quota must not stop the library from loading. The
        // repaired IDs stay in memory and the repair runs again next load.
        console.warn('[Store] Could not save repaired local IDs:', err);
      }
    }
  }
  rebuildLocalLayout();
}

// --- Legacy save (localStorage fallback when Convex is not active) ---
export function saveData(): void {
  if (_convexActive) return; // Convex handles persistence
  // The library is three keys written one after another; keep the complete
  // previous set so a failure on any of them can be undone as a whole.
  const previous = {
    data: localStorage.getItem(SPEED_DIAL_DATA_KEY),
    groups: localStorage.getItem(SPEED_DIAL_GROUPS_KEY),
    meta: localStorage.getItem(SPEED_DIAL_SNAPSHOT_META_KEY),
  };
  try {
    writeSnapshotCache();
  } catch (err) {
    // Storage full: put storage and memory back to the last complete save,
    // so the screen never shows a change that won't survive a reload (#53).
    restoreSavedLibrary(previous);
    throw err;
  }
  rebuildLocalLayout();
  void maybeCountLocalUser();
}

function restoreSavedLibrary(previous: { data: string | null; groups: string | null; meta: string | null }): void {
  for (const [key, value] of [
    [SPEED_DIAL_DATA_KEY, previous.data],
    [SPEED_DIAL_GROUPS_KEY, previous.groups],
    [SPEED_DIAL_SNAPSHOT_META_KEY, previous.meta],
  ] as const) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // Restoring the smaller previous value normally fits; keep going.
    }
  }
  lastLibrarySnapshot = previous.data;
  lastGroupsSnapshot = previous.groups;
  _snapshotMeta = parseSnapshotMeta(previous.meta);
  try {
    const saved = previous.data ? JSON.parse(previous.data) : [];
    _categories = Array.isArray(saved) ? saved : [];
    const groups = previous.groups ? JSON.parse(previous.groups) : [];
    _localTabGroups = Array.isArray(groups) ? groups : [];
  } catch {
    // Keep what is in memory if the saved copy can't be read.
  }
  rebuildLocalLayout();
  rerender();
}

// --- Bulk local changes (#59) ---
// Each local save serialises the whole library and each re-render rebuilds
// every card, so a bulk action over hundreds of bookmarks froze the tab.
// Inside runBulkChanges, single-bookmark edits change memory and are recorded
// as patches. At the end the batch re-reads the stored library, applies each
// patch only to a bookmark still as the edit found it, and saves once, so a
// change another tab saved meanwhile is never overwritten.
let _bulkDepth = 0;
let _bulkDirty = false;

interface BookmarkFields {
  title: string;
  url: string;
  iconPath: string | null;
  importedFavicon?: true;
  categoryId: string;
}
interface BulkPatch {
  id: string;
  before: BookmarkFields;
  after: BookmarkFields;
}
let _bulkPatches: BulkPatch[] = [];
let _bulkSkipped = 0;

function bookmarkFields(bookmark: Bookmark, categoryId: string): BookmarkFields {
  return {
    title: bookmark.title,
    url: bookmark.url,
    iconPath: bookmark.iconPath ?? null,
    importedFavicon: bookmark.importedFavicon,
    categoryId,
  };
}

function sameFields(a: BookmarkFields, b: BookmarkFields): boolean {
  return a.title === b.title && a.url === b.url && a.iconPath === b.iconPath
    && a.importedFavicon === b.importedFavicon && a.categoryId === b.categoryId;
}

/** Apply a recorded edit to the library in memory; false if the bookmark changed since. */
function applyPatch(patch: BulkPatch): boolean {
  const source = _categories.find((c) => c.bookmarks.some((b) => b.id === patch.id));
  const bookmark = source?.bookmarks.find((b) => b.id === patch.id);
  if (!source || !bookmark || !sameFields(bookmarkFields(bookmark, source.id), patch.before)) return false;
  const target = _categories.find((c) => c.id === patch.after.categoryId);
  if (!target) return false;
  bookmark.title = patch.after.title;
  bookmark.url = patch.after.url;
  bookmark.iconPath = patch.after.iconPath;
  if (patch.after.importedFavicon) bookmark.importedFavicon = true;
  else delete bookmark.importedFavicon;
  if (target !== source) {
    source.bookmarks = source.bookmarks.filter((b) => b.id !== patch.id);
    target.bookmarks.push(bookmark);
  }
  return true;
}

/** A bulk run stopped before saving anything; the message says why. */
export class BulkStoppedError extends Error {}

const PENDING_CONFLICT_MESSAGE = 'Your bookmarks changed in another tab, so this tab now shows them. Your last reorder in this tab was not saved, and nothing else was changed. Try again.';

/** Whether another tab saved the library or its tab groups since this tab last did. */
function storedChangedElsewhere(): boolean {
  return localStorage.getItem(SPEED_DIAL_DATA_KEY) !== lastLibrarySnapshot
    || localStorage.getItem(SPEED_DIAL_GROUPS_KEY) !== lastGroupsSnapshot;
}
const UNREADABLE_LIBRARY_MESSAGE = 'The saved library could not be read, so nothing was saved.';

/** The stored library, or null when it is there but unreadable. */
function readStoredCategories(): Category[] | null {
  const saved = localStorage.getItem(SPEED_DIAL_DATA_KEY);
  if (saved === null) return [];
  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Put memory back as it was before the batch's edits, newest first. */
function revertPatches(patches: BulkPatch[]): void {
  for (const patch of [...patches].reverse()) {
    applyPatch({ id: patch.id, before: patch.after, after: patch.before });
  }
  rebuildLocalLayout();
}

/** Replace memory with the stored library, dropping unsaved in-memory edits. */
function reloadStoredLibrary(categories: Category[]): void {
  lastLibrarySnapshot = localStorage.getItem(SPEED_DIAL_DATA_KEY);
  lastGroupsSnapshot = localStorage.getItem(SPEED_DIAL_GROUPS_KEY);
  _categories = categories;
  try {
    const groups = JSON.parse(localStorage.getItem(SPEED_DIAL_GROUPS_KEY) ?? '[]');
    if (Array.isArray(groups)) _localTabGroups = groups;
  } catch { /* keep memory */ }
  rebuildLocalLayout();
}

async function commitLocalChange(patch?: BulkPatch): Promise<void> {
  if (_bulkDepth > 0) {
    if (patch) _bulkPatches.push(patch);
    _bulkDirty = true;
    return;
  }
  const saved = saveData();
  rerender();
  await saved;
}

async function batched(fn: () => Promise<void>): Promise<void> {
  if (_bulkDepth === 0 && !_convexActive && _deferredLocalSaveTimer) {
    // This tab has a change still waiting to be saved. Writing it is safe
    // only if no other tab saved since: otherwise it would overwrite them, so
    // drop it (it must not fire later either) and show what is stored.
    if (storedChangedElsewhere()) {
      clearTimeout(_deferredLocalSaveTimer);
      _deferredLocalSaveTimer = null;
      const stored = readStoredCategories();
      if (stored) reloadStoredLibrary(stored);
      rerender();
      throw new BulkStoppedError(PENDING_CONFLICT_MESSAGE);
    }
    flushDeferredLocalPersistence();
  }
  _bulkDepth++;
  try {
    await fn();
  } finally {
    _bulkDepth--;
    if (_bulkDepth === 0 && _bulkDirty) {
      _bulkDirty = false;
      const patches = _bulkPatches;
      _bulkPatches = [];
      if (_convexActive) {
        rerender();
      } else {
        // Start again from what is stored (another tab may have saved) and
        // apply only the edits whose bookmark is still as they found it.
        const stored = readStoredCategories();
        if (!stored) {
          revertPatches(patches);
          discardGroupEntries();
          rerender();
          // eslint-disable-next-line no-unsafe-finally
          throw new BulkStoppedError(UNREADABLE_LIBRARY_MESSAGE);
        }
        reloadStoredLibrary(stored);
        const skipped = patches.filter((patch) => !applyPatch(patch)).length;
        _bulkSkipped += skipped;
        if (skipped > 0) {
          // Undo would replay edits that were not applied: keep no undo step,
          // and a replay that skipped edits is not kept for redo either.
          discardGroupEntries();
          forgetCurrentReplay();
        }
        persistLibrary(_categories);
        rebuildLocalLayout();
        rerender();
        void maybeCountLocalUser();
      }
    }
  }
}

/**
 * Run many bookmark edits as one save, one re-render and one undo step.
 * Resolves to the number of edits left out because another tab changed
 * those bookmarks meanwhile (then the run has no undo step).
 */
export async function runBulkChanges(fn: () => Promise<void>): Promise<number> {
  _bulkSkipped = 0;
  await runInUndoGroup(() => batched(fn), batched);
  return _bulkSkipped;
}

// --- Preferences callback ---
export function setPreferencesCallback(cb: (prefs: UserPreferences) => void): void {
  _prefsCallback = cb;
}

/** Store a reference to the preferences collector so we can push initial values to Convex. */
export function setPreferencesCollector(fn: () => UserPreferences): void {
  _prefsCollector = fn;
}

function preferencesEqual(a: UserPreferences, b: UserPreferences): boolean {
  return a.theme === b.theme
    && a.accentColorDark === b.accentColorDark
    && a.accentColorLight === b.accentColorLight
    && a.wireframeDark === b.wireframeDark
    && a.wireframeLight === b.wireframeLight
    && a.cardSize === b.cardSize
    && a.pageWidth === b.pageWidth
    && a.showCardNames === b.showCardNames
    && a.autofillUrl === b.autofillUrl
    && a.openBookmarksInNewTab === b.openBookmarksInNewTab
    && a.useBruteProfilePicture === b.useBruteProfilePicture;
}

function markPendingLocalPrefs(prefs: UserPreferences): void {
  _pendingLocalPrefs = prefs;
  _pendingLocalPrefsExpiresAt = Date.now() + PENDING_PREFS_STALE_MS;
}

function shouldIgnoreIncomingPrefs(prefs: UserPreferences): boolean {
  if (!_pendingLocalPrefs) return false;
  if (preferencesEqual(prefs, _pendingLocalPrefs)) {
    _pendingLocalPrefs = null;
    _pendingLocalPrefsExpiresAt = 0;
    return false;
  }
  if (Date.now() < _pendingLocalPrefsExpiresAt) return true;
  _pendingLocalPrefs = null;
  _pendingLocalPrefsExpiresAt = 0;
  return false;
}

/**
 * Called by theme.ts / preferences.ts after any user-initiated preference change.
 * Debounced — collects current state and saves to Convex after 500ms of inactivity.
 */
export function savePreferencesToConvex(getPrefs: () => UserPreferences): void {
  if (!_convexActive || _applyingFromConvex) return;

  const prefs = getPrefs();
  markPendingLocalPrefs(prefs);
  if (_prefsSaveTimer) clearTimeout(_prefsSaveTimer);
  _prefsSaveTimer = setTimeout(async () => {
    const client = getConvexClient();
    if (!client) return;
    try {
      await client.mutation(api.preferences.set, {
        theme: prefs.theme,
        accentColorDark: prefs.accentColorDark ?? undefined,
        accentColorLight: prefs.accentColorLight ?? undefined,
        wireframeDark: prefs.wireframeDark,
        wireframeLight: prefs.wireframeLight,
        cardSize: prefs.cardSize,
        pageWidth: prefs.pageWidth,
        showCardNames: prefs.showCardNames,
        autofillUrl: prefs.autofillUrl ?? undefined,
        openBookmarksInNewTab: prefs.openBookmarksInNewTab,
        useBruteProfilePicture: prefs.useBruteProfilePicture,
      });
    } catch (err) {
      if (_pendingLocalPrefs && preferencesEqual(_pendingLocalPrefs, prefs)) {
        _pendingLocalPrefs = null;
        _pendingLocalPrefsExpiresAt = 0;
      }
      console.error('[Store] Failed to save preferences:', err);
    }
  }, 500);
}

/**
 * Flush any pending debounced preference save immediately.
 * Called on mouseup / click in the size controller to ensure
 * card size and page width are persisted before a potential refresh.
 */
export function flushPreferencesToConvex(getPrefs: () => UserPreferences): void {
  if (!_convexActive || _applyingFromConvex) return;
  if (_prefsSaveTimer) {
    clearTimeout(_prefsSaveTimer);
    _prefsSaveTimer = null;
  }
  const client = getConvexClient();
  if (!client) return;
  const prefs = getPrefs();
  markPendingLocalPrefs(prefs);
  client.mutation(api.preferences.set, {
    theme: prefs.theme,
    accentColorDark: prefs.accentColorDark ?? undefined,
    accentColorLight: prefs.accentColorLight ?? undefined,
    wireframeDark: prefs.wireframeDark,
    wireframeLight: prefs.wireframeLight,
    cardSize: prefs.cardSize,
    pageWidth: prefs.pageWidth,
    showCardNames: prefs.showCardNames,
    autofillUrl: prefs.autofillUrl ?? undefined,
    openBookmarksInNewTab: prefs.openBookmarksInNewTab,
    useBruteProfilePicture: prefs.useBruteProfilePicture,
  }).catch((err) => {
    if (_pendingLocalPrefs && preferencesEqual(_pendingLocalPrefs, prefs)) {
      _pendingLocalPrefs = null;
      _pendingLocalPrefsExpiresAt = 0;
    }
    console.error('[Store] Failed to flush preferences:', err);
  });
}

/** True when applying preferences from a Convex subscription (prevents save loops). */
export function isApplyingFromConvex(): boolean {
  return _applyingFromConvex;
}

// --- Convex activation ---
export function activateConvex(): void {
  if (_convexActive) return; // idempotent

  const client = getConvexClient();
  if (!client) return;

  _convexActive = true;
  _convexHydrated = false;
  console.log('[Store] Activating Convex subscriptions');
  subscribeToAccount(client);
}

/**
 * Without a valid sign-in the server answers every query as if the account
 * were empty. Stop listening while that lasts, so the library on screen and
 * its cache stay as they are, and load everything again once signed in.
 */
export function handleConvexAuthChange(isAuthenticated: boolean): void {
  if (!_convexActive) return;
  if (!isAuthenticated) {
    unsubscribeFromAccount();
    return;
  }
  const client = getConvexClient();
  if (client && _unsubscribes.length === 0) subscribeToAccount(client);
}

function subscribeToAccount(client: ConvexClient): void {
  // Updates from a session that has since ended (sign-out, account switch)
  // are ignored, even if one is delivered after unsubscribing.
  const session = ++_convexSession;
  const live = () => _convexActive && session === _convexSession;

  // Subscribe to categories
  _unsubscribes.push(client.onUpdate(api.categories.list, {}, (result) => {
    if (!live()) return;
    _rawCategories = result;
    scheduleRebuild();
  }));

  // Subscribe to tab groups
  _unsubscribes.push(client.onUpdate(api.tabGroups.list, {}, (result) => {
    if (!live()) return;
    _rawTabGroups = result;
    scheduleRebuild();
  }));

  // Subscribe to bookmarks
  _unsubscribes.push(client.onUpdate(api.bookmarks.listAll, {}, (result) => {
    if (!live()) return;
    _rawBookmarks = result;
    scheduleRebuild();
  }));

  _unsubscribes.push(client.onUpdate(api.syncMeta.getWatermark, {}, (result) => {
    if (!live()) return;
    if (result?.source === 'watermark') {
      _currentWatermark = {
        revision: result.revision,
        updatedAt: result.updatedAt,
      };
      debouncedCacheToLocalStorage();
    }
  }));

  // Subscribe to preferences
  _unsubscribes.push(client.onUpdate(api.preferences.get, {}, (result) => {
    if (!live()) return;
    if (!result) {
      // No prefs in Convex yet — push current localStorage values as initial state
      if (_prefsCollector) {
        flushPreferencesToConvex(_prefsCollector);
      }
      return;
    }
    if (!_prefsCallback) return;
    const prefs: UserPreferences = {
      theme: result.theme === 'light' || result.theme === 'auto' ? result.theme : 'dark',
      accentColorDark: result.accentColorDark ?? null,
      accentColorLight: result.accentColorLight ?? null,
      wireframeDark: result.wireframeDark ?? false,
      wireframeLight: result.wireframeLight ?? false,
      cardSize: result.cardSize ?? 90,
      pageWidth: result.pageWidth ?? 100,
      showCardNames: result.showCardNames ?? true,
      autofillUrl: result.autofillUrl ?? false,
      openBookmarksInNewTab: result.openBookmarksInNewTab ?? true,
      useBruteProfilePicture: result.useBruteProfilePicture ?? false,
    };
    if (shouldIgnoreIncomingPrefs(prefs)) return;
    _applyingFromConvex = true;
    try {
      _prefsCallback(prefs);
    } finally {
      _applyingFromConvex = false;
    }
  }));
}

function unsubscribeFromAccount(): void {
  _convexSession++;
  for (const unsub of _unsubscribes) unsub();
  _unsubscribes = [];
  _rawCategories = null;
  _rawBookmarks = null;
  _rawTabGroups = null;
}

/** Tear down all Convex subscriptions. */
export function deactivateConvex(): void {
  stopConvexAuth();
  unsubscribeFromAccount();
  // A cache write still queued from the ended session must not run.
  if (_localStorageTimer) {
    clearTimeout(_localStorageTimer);
    _localStorageTimer = null;
  }
  _convexActive = false;
  _migrationChecked = false;
  _convexHydrated = false;
  _currentWatermark = null;
}

// --- Debounced rebuild scheduling ---
let _rebuildScheduled = false;
function scheduleRebuild(): void {
  if (_rebuildScheduled) return;
  _rebuildScheduled = true;
  queueMicrotask(() => {
    _rebuildScheduled = false;
    rebuild();
  });
}

// --- Debounced localStorage cache ---
let _localStorageTimer: ReturnType<typeof setTimeout> | null = null;
function debouncedCacheToLocalStorage(): void {
  if (_localStorageTimer) clearTimeout(_localStorageTimer);
  _localStorageTimer = setTimeout(() => {
    writeSnapshotCache();
  }, 100);
}

// --- Pure denormalization (extracted for testability) ---

interface RawCategory { _id: string; name: string; order: number; groupId?: string | null; }
interface RawBookmark { _id: string; title: string; url: string; iconPath?: string | null; importedFavicon?: true; order: number; categoryId: string; }
interface RawTabGroup { _id: string; name: string; order: number; }

export interface RebuildResult {
  categories: Category[];
  layoutItems: LayoutItem[];
  tabGroups: TabGroup[];
}

/**
 * Pure function: denormalize raw Convex subscription data into app state.
 * Exported for unit testing — called internally by rebuild().
 */
export function denormalize(
  rawCategories: RawCategory[],
  rawBookmarks: RawBookmark[],
  rawTabGroups: RawTabGroup[],
): RebuildResult {
  // Group bookmarks by categoryId
  const bookmarksByCategory = new Map<string, RawBookmark[]>();
  for (const b of rawBookmarks) {
    if (!bookmarksByCategory.has(b.categoryId)) {
      bookmarksByCategory.set(b.categoryId, []);
    }
    bookmarksByCategory.get(b.categoryId)!.push(b);
  }

  // Build denormalized Category[]
  const allCategories: Category[] = [...rawCategories]
    .sort((a, b) => a.order - b.order)
    .map((cat) => {
      const catBookmarks = bookmarksByCategory.get(cat._id) ?? [];
      catBookmarks.sort((a, b) => a.order - b.order);
      return {
        id: cat._id,
        name: cat.name,
        order: cat.order,
        groupId: cat.groupId ?? undefined,
        bookmarks: catBookmarks.map((b) => ({
          id: b._id,
          title: b.title,
          url: b.url,
          iconPath: b.iconPath ?? null,
          importedFavicon: b.importedFavicon,
          order: b.order,
        })),
      };
    });

  // Build LayoutItem[] — merge ungrouped categories and tab groups by order
  const groupMap = new Map<string, TabGroup>();
  for (const g of rawTabGroups) {
    groupMap.set(g._id, {
      id: g._id,
      name: g.name,
      order: g.order,
      categories: [],
    });
  }

  const ungrouped: LayoutItem[] = [];
  for (const cat of allCategories) {
    if (cat.groupId && groupMap.has(cat.groupId)) {
      groupMap.get(cat.groupId)!.categories.push(cat);
    } else {
      ungrouped.push({ type: 'category', category: cat });
    }
  }

  for (const group of groupMap.values()) {
    group.categories.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  const groupItems: LayoutItem[] = Array.from(groupMap.values())
    .filter((g) => g.categories.length > 0)
    .map((g) => ({ type: 'tabGroup', group: g }));

  const layoutItems = [...ungrouped, ...groupItems].sort((a, b) => {
    const orderA = a.type === 'category' ? (a.category.order ?? 0) : a.group.order;
    const orderB = b.type === 'category' ? (b.category.order ?? 0) : b.group.order;
    return orderA - orderB;
  });

  const tabGroups = Array.from(groupMap.values()).sort((a, b) => a.order - b.order);

  return { categories: allCategories, layoutItems, tabGroups };
}

// --- Denormalize Convex data into Category[] and LayoutItem[] ---
function rebuild(): void {
  if (_rawCategories === null || _rawBookmarks === null || _rawTabGroups === null) return;
  _convexHydrated = true;

  // On first data arrival in sync mode, offer to bring a set-aside local
  // library into the account. The sync cache is account data and is never
  // offered: it may belong to someone else or predate an erase.
  if (!_migrationChecked) {
    _migrationChecked = true;
    if (getAppMode() === 'sync') {
      const accountEmpty = _rawCategories.length === 0 && _rawBookmarks.length === 0;
      const aside = readSetAsideLocalLibrary();
      if (aside && !aside.keptSeparate && aside.categories.length > 0) {
        void promptMigration(aside, accountEmpty);
      } else if (accountEmpty) {
        void promptSeedDefaults();
      }
    }
  }

  const result = denormalize(_rawCategories, _rawBookmarks, _rawTabGroups);
  _categories = result.categories;
  _layoutItems = result.layoutItems;
  _tabGroups = result.tabGroups;
  _localTabGroups = result.tabGroups.map((g) => ({
    id: g.id,
    name: g.name,
    order: g.order,
  }));

  // Cache to localStorage for instant restore (debounced)
  debouncedCacheToLocalStorage();

  rerender();
}

// --- Migration prompt ---
/** Local bookmarks the account can't hold (not web links, or links over 2048 characters). */
export function countUnsyncableBookmarks(data: Category[]): number {
  return data.reduce((sum, cat) => sum + cat.bookmarks.filter((bk) => !normalizeWebUrl(bk.url)).length, 0);
}

/** Titles and category names a sync migration has to shorten. */
export function countShortenedForSync(data: Category[]): number {
  return data.reduce((sum, cat) => sum
    + (cat.name.trim().length > MAX_NAME_LENGTH ? 1 : 0)
    + cat.bookmarks.filter((bk) => normalizeWebUrl(bk.url) && bk.title.trim().length > MAX_TITLE_LENGTH).length, 0);
}

/** What can't move to the account unchanged, said before the choice (#46). */
function migrationNote(categories: Category[]): string {
  const left = countUnsyncableBookmarks(categories);
  const shortened = countShortenedForSync(categories);
  const notes: string[] = [];
  if (left) {
    notes.push(`${left} ${left === 1 ? 'bookmark isn\'t a web link' : 'bookmarks aren\'t web links'} (or ${left === 1 ? 'is' : 'are'} too long) and can't be synced: ${left === 1 ? 'it' : 'they'} will be removed from this browser too. Export a backup from Settings first to keep ${left === 1 ? 'it' : 'them'}.`);
  }
  if (shortened) {
    notes.push(`${shortened} long ${shortened === 1 ? 'title or category name' : 'titles or category names'} will be shortened.`);
  }
  return notes.length ? ` ${notes.join(' ')}` : '';
}

async function promptMigration(aside: SetAsideLocalLibrary, accountEmpty: boolean): Promise<void> {
  const count = countBookmarks(aside.categories);
  const noun = count === 1 ? 'bookmark' : 'bookmarks';
  const message = (accountEmpty
    ? `Save your ${count} local ${noun} to your account for cross-device sync?`
    : `Your account already has bookmarks. Add your ${count} local ${noun} to it as well? If you keep them separate, they stay on this device and come back if you use it locally again.`)
    + migrationNote(aside.categories);
  const choice = await styledConfirm(message, 'Local bookmarks', accountEmpty ? 'Save' : 'Add to account', 'Keep separate');
  if (choice === null) return; // Dismissed: ask again next time.
  if (!choice) {
    writeSetAsideLocalLibrary({ ...aside, keptSeparate: true });
    return;
  }

  const client = getConvexClient();
  if (!client) return;

  try {
    await importToSync(client, aside.categories, false, aside.tabGroups);
    localStorage.removeItem(LOCAL_LIBRARY_KEY);
    console.log('[Store] Migration complete');
    // Subscriptions will fire and rebuild automatically
  } catch (error) {
    console.error('[Store] Migration failed:', error);
    await styledAlert('Migration failed. Your local bookmarks are still saved on this device.', 'Migration');
  }
}

// --- Seed defaults prompt ---
async function promptSeedDefaults(): Promise<void> {
  if (!(await styledConfirm('Load sample bookmarks to explore the app?', 'Welcome'))) {
    return;
  }

  const client = getConvexClient();
  if (!client) return;

  try {
    // The server builds the sample library itself (convex/seed.ts).
    await client.mutation(api.seed.seedDefaults, {});
    console.log('[Store] Seed defaults loaded');
    // Subscriptions will fire and rebuild automatically
  } catch (error) {
    console.error('[Store] Seed defaults failed:', error);
    await styledAlert('Failed to load sample bookmarks. Please try again.', 'Error');
  }
}

// --- Local seed defaults (for first-time local-only users) ---
export function seedLocalDefaults(): void {
  // Only seed if localStorage is empty
  const savedData = localStorage.getItem(SPEED_DIAL_DATA_KEY);
  if (savedData) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(savedData);
    } catch {
      parsed = null;
    }
    if (Array.isArray(parsed) && parsed.length > 0) return;
  }

  let catOrder = 1;
  const categories: Category[] = [];
  const tabGroups: { id: string; name: string; order: number }[] = [];

  for (const item of DEFAULT_LAYOUT) {
    let groupId: string | undefined;
    if (item.type === 'group') {
      groupId = newLocalId('g');
      tabGroups.push({ id: groupId, name: item.name, order: item.order });
    }

    for (const cat of item.categories) {
      categories.push({
        id: newLocalId('c'),
        name: cat.name,
        order: catOrder++,
        groupId,
        bookmarks: cat.bookmarks.map((b) => ({
          id: newLocalId('b'),
          title: b.title,
          url: b.url,
          iconPath: null,
          order: b.order,
        })),
      });
    }
  }

  _categories = categories;
  _localTabGroups = tabGroups;
  writeSnapshotCache();
  rebuildLocalLayout();
  rerender();
}

// --- Mutation helpers ---

export async function createCategory(name: string, groupId?: string): Promise<string> {
  let newId: string;
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      newId = await client.mutation(api.categories.create, {
        name,
        groupId: groupId as Id<'tabGroups'> | undefined,
      });
    } catch (err) {
      console.error('[Store] createCategory failed:', err);
      throw err;
    }
  } else {
    newId = newLocalId('c');
    const category: Category = { id: newId, name, bookmarks: [] };
    if (groupId) {
      const inGroup = _categories.filter((c) => c.groupId === groupId);
      const maxOrder = inGroup.reduce((max, c) => Math.max(max, c.order ?? 0), 0);
      category.groupId = groupId;
      category.order = maxOrder + 1;
    } else {
      // Last, as in sync mode; without an order it sorted first (#57).
      category.order = maxTopLevelOrder(_categories, _localTabGroups) + 1;
    }
    _categories.push(category);
    saveData();
    rerender();
  }
  if (!isUndoing()) {
    const ref = { currentId: newId };
    pushUndo({
      undo: () => deleteCategory(ref.currentId),
      redo: async () => { ref.currentId = await createCategory(name, groupId); },
    });
  }
  return newId;
}

export async function updateCategory(id: string, name: string): Promise<void> {
  let oldName: string | undefined;
  if (!isUndoing()) {
    const cat = _categories.find((c) => c.id === id);
    if (cat) oldName = cat.name;
  }
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.categories.update, {
        id: id as Id<'categories'>,
        name,
      });
    } catch (err) {
      console.error('[Store] updateCategory failed:', err);
      throw err;
    }
  } else {
    const cat = _categories.find((c) => c.id === id);
    if (cat) cat.name = name;
    saveData();
    rerender();
  }
  if (!isUndoing() && oldName !== undefined) {
    pushUndo({
      undo: () => updateCategory(id, oldName!),
      redo: () => updateCategory(id, name),
    });
  }
}

export async function deleteCategory(id: string): Promise<void> {
  let capturedData: { name: string; bookmarks: Bookmark[]; groupId?: string; order?: number } | undefined;
  if (!isUndoing()) {
    const cat = _categories.find((c) => c.id === id);
    if (cat) {
      capturedData = { name: cat.name, bookmarks: cat.bookmarks.map((b) => ({ ...b })), groupId: cat.groupId, order: cat.order };
    }
  }
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.categories.remove, {
        id: id as Id<'categories'>,
      });
    } catch (err) {
      console.error('[Store] deleteCategory failed:', err);
      throw err;
    }
  } else {
    _categories = _categories.filter((c) => c.id !== id);
    saveData();
    rerender();
  }
  if (!isUndoing() && capturedData) {
    const data = capturedData;
    const ref = { currentId: id };
    pushUndo({
      undo: async () => {
        // Back in its tab group (if that still exists) and at its old place.
        const groupStillThere = data.groupId && getTabGroups().some((g) => g.id === data.groupId);
        ref.currentId = await createCategory(data.name, groupStillThere ? data.groupId : undefined);
        if (data.order !== undefined) await reorderCategory(ref.currentId, data.order);
        for (const bk of data.bookmarks) {
          await createBookmark(ref.currentId, bk.title, bk.url, bk.iconPath, bk.importedFavicon);
        }
      },
      redo: () => deleteCategory(ref.currentId),
    });
  }
}

export async function createBookmark(
  categoryId: string,
  title: string,
  url: string,
  iconPath: string | null,
  importedFavicon?: true,
): Promise<string> {
  let newId: string;
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      newId = await client.mutation(api.bookmarks.create, {
        categoryId: categoryId as Id<'categories'>,
        title,
        url,
        iconPath: iconPath ?? undefined,
        importedFavicon,
      });
    } catch (err) {
      console.error('[Store] createBookmark failed:', err);
      throw err;
    }
  } else {
    // Undo and redo restore bookmarks that were already stored, which older
    // local data may hold with other schemes. New bookmarks must be web links.
    if (!isUndoing() && !isWebUrl(url)) throw new Error(WEB_URL_ERROR);
    const cat = _categories.find((c) => c.id === categoryId);
    // Another tab may have deleted the category while the form was open (#54).
    if (!cat) throw new Error(MISSING_CATEGORY_ERROR);
    newId = newLocalId('b');
    cat.bookmarks.push({ id: newId, title, url, iconPath, importedFavicon });
    saveData();
    rerender();
  }
  if (!isUndoing()) {
    const ref = { currentId: newId };
    pushUndo({
      undo: () => deleteBookmarkById(ref.currentId),
      redo: async () => { ref.currentId = await createBookmark(categoryId, title, url, iconPath, importedFavicon); },
    });
  }
  return newId;
}

export async function updateBookmark(
  id: string,
  title: string,
  url: string,
  iconPath: string | null,
  categoryId?: string,
  importedFavicon?: boolean,
): Promise<void> {
  let oldImportedFavicon: true | undefined;
  let oldTitle: string | undefined;
  let oldUrl: string | undefined;
  let oldIconPath: string | null = null;
  let oldCategoryId: string | undefined;
  if (!isUndoing()) {
    for (const cat of _categories) {
      const bk = cat.bookmarks.find((b) => b.id === id);
      if (bk) {
        oldTitle = bk.title;
        oldUrl = bk.url;
        oldIconPath = bk.iconPath;
        oldImportedFavicon = bk.importedFavicon;
        oldCategoryId = cat.id;
        break;
      }
    }
  }
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.bookmarks.update, {
        id: id as Id<'bookmarks'>,
        title,
        url,
        iconPath: iconPath ?? undefined,
        importedFavicon,
        categoryId: categoryId ? (categoryId as Id<'categories'>) : undefined,
      });
    } catch (err) {
      console.error('[Store] updateBookmark failed:', err);
      throw err;
    }
  } else {
    let sourceCat: Category | undefined;
    let bookmark: Bookmark | undefined;
    for (const cat of _categories) {
      const bk = cat.bookmarks.find((b) => b.id === id);
      if (bk) {
        sourceCat = cat;
        bookmark = bk;
        break;
      }
    }
    // Another tab may have deleted the bookmark (or its category) while its
    // form was open: say so instead of dropping the edit (#54).
    if (!bookmark && !isUndoing()) throw new Error(MISSING_BOOKMARK_ERROR);
    // Older local data can hold other schemes; refuse only a new non-web URL.
    // Undo and redo may put back a stored link of another scheme.
    if (bookmark && url !== bookmark.url && !isUndoing() && !isWebUrl(url)) throw new Error(WEB_URL_ERROR);
    // The destination may have been deleted in another tab since the form
    // opened: check it before touching the source (#54).
    if (bookmark && categoryId && sourceCat && categoryId !== sourceCat.id && !_categories.some((c) => c.id === categoryId)) {
      throw new Error(MISSING_CATEGORY_ERROR);
    }
    const before = bookmark && sourceCat ? bookmarkFields(bookmark, sourceCat.id) : undefined;
    if (bookmark) {
      bookmark.title = title;
      bookmark.url = url;
      const keepBrowserIcon = importedFavicon ?? (iconPath === bookmark.iconPath && bookmark.importedFavicon);
      bookmark.importedFavicon = keepBrowserIcon && iconPath?.startsWith('data:') ? true : undefined;
      bookmark.iconPath = iconPath;
      // Move to different category if requested
      if (categoryId && sourceCat && categoryId !== sourceCat.id) {
        sourceCat.bookmarks = sourceCat.bookmarks.filter((b) => b.id !== id);
        const targetCat = _categories.find((c) => c.id === categoryId);
        if (targetCat) targetCat.bookmarks.push(bookmark);
      }
    }
    const placed = bookmark && _categories.find((c) => c.bookmarks.includes(bookmark!));
    await commitLocalChange(before && bookmark && placed
      ? { id, before, after: bookmarkFields(bookmark, placed.id) }
      : undefined);
  }
  if (!isUndoing() && oldTitle !== undefined) {
    const ot = oldTitle, ou = oldUrl!, oi = oldIconPath, oc = oldCategoryId;
    pushUndo({
      undo: () => updateBookmark(id, ot, ou, oi, oc, oldImportedFavicon ?? false),
      redo: () => updateBookmark(id, title, url, iconPath, categoryId, importedFavicon),
    });
  }
}

export async function replaceBookmarkIcon(
  bookmark: Pick<Bookmark, 'id' | 'url' | 'iconPath' | 'importedFavicon'>,
  iconPath: string | null,
  importedFavicon?: true,
): Promise<boolean> {
  const { id, url } = bookmark;
  const expected = { url, iconPath: bookmark.iconPath ?? null, importedFavicon: bookmark.importedFavicon };
  if (_convexActive) {
    const applied = await requireConvexClient().mutation(api.bookmarks.replaceIcon, {
      id: id as Id<'bookmarks'>, expected, iconPath, importedFavicon,
    });
    if (!applied) return false;
  } else {
    const source = _categories.find(cat => cat.bookmarks.some(b => b.id === id));
    const current = source?.bookmarks.find(b => b.id === id);
    if (!source || !current || !sameBookmarkIcon(current, expected)) return false;
    // Local saves serialize the whole library. Skip a stale tab's refresh if
    // another tab has since saved a newer copy. In a bulk run the final save
    // checks each bookmark against the stored copy instead.
    if (_bulkDepth === 0 && localStorage.getItem(SPEED_DIAL_DATA_KEY) !== lastLibrarySnapshot) return false;
    const before = bookmarkFields(current, source.id);
    current.iconPath = iconPath;
    current.importedFavicon = importedFavicon;
    await commitLocalChange({ id, before, after: bookmarkFields(current, source.id) });
  }
  if (!isUndoing()) {
    const previous = { id, ...expected };
    const next = { id, url, iconPath, importedFavicon };
    pushUndo({
      undo: async () => { await replaceBookmarkIcon(next, previous.iconPath, previous.importedFavicon); },
      redo: async () => { await replaceBookmarkIcon(previous, iconPath, importedFavicon); },
    });
  }
  return true;
}

export async function deleteBookmarkById(id: string): Promise<void> {
  let capturedCatId: string | undefined;
  let capturedBk: Bookmark | undefined;
  if (!isUndoing()) {
    for (const cat of _categories) {
      const bk = cat.bookmarks.find((b) => b.id === id);
      if (bk) {
        capturedCatId = cat.id;
        capturedBk = { ...bk };
        break;
      }
    }
  }
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.bookmarks.remove, {
        id: id as Id<'bookmarks'>,
      });
    } catch (err) {
      console.error('[Store] deleteBookmarkById failed:', err);
      throw err;
    }
  } else {
    for (const cat of _categories) {
      const idx = cat.bookmarks.findIndex((b) => b.id === id);
      if (idx !== -1) {
        cat.bookmarks.splice(idx, 1);
        break;
      }
    }
    saveData();
    rerender();
  }
  if (!isUndoing() && capturedBk && capturedCatId) {
    const bk = capturedBk;
    const catId = capturedCatId;
    const ref = { currentId: id };
    pushUndo({
      undo: async () => { ref.currentId = await createBookmark(catId, bk.title, bk.url, bk.iconPath, bk.importedFavicon); },
      redo: () => deleteBookmarkById(ref.currentId),
    });
  }
}

export async function reorderCategory(id: string, order: number): Promise<void> {
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.categories.reorder, {
        id: id as Id<'categories'>,
        order,
      });
    } catch (err) {
      console.error('[Store] reorderCategory failed:', err);
      throw err;
    }
  } else {
    const cat = _categories.find((c) => c.id === id);
    if (!cat) return;
    cat.order = order;
    applyLocalLayoutOrderChange();
  }
}

export async function reorderBookmark(
  id: string,
  order: number,
  categoryId?: string,
): Promise<void> {
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.bookmarks.reorder, {
        id: id as Id<'bookmarks'>,
        order,
        categoryId: categoryId ? (categoryId as Id<'categories'>) : undefined,
      });
    } catch (err) {
      console.error('[Store] reorderBookmark failed:', err);
      throw err;
    }
  }
  // Legacy reorder is handled inline in drag-drop.ts (splice-based)
}

// --- Tab Group mutation helpers ---

export async function createTabGroup(name: string, categoryIds: string[], order?: number): Promise<void> {
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.tabGroups.createWithCategories, {
        name,
        categoryIds: categoryIds as Id<'categories'>[],
        order,
      });
    } catch (err) {
      console.error('[Store] createTabGroup failed:', err);
      throw err;
    }
  } else {
    const groupId = newLocalId('g');
    // Use the minimum order of grouped categories (same ?? 0 fallback as rebuildLocalLayout sort)
    const catOrders = categoryIds
      .map((id) => _categories.find((c) => c.id === id))
      .filter(Boolean)
      .map((c) => c!.order ?? 0);
    const groupOrder = order ?? (catOrders.length > 0 ? Math.min(...catOrders) : 0);
    _localTabGroups.push({ id: groupId, name, order: groupOrder });
    for (let i = 0; i < categoryIds.length; i++) {
      const catId = categoryIds[i];
      const cat = _categories.find((c) => c.id === catId);
      if (cat) {
        cat.groupId = groupId;
        cat.order = i + 1;
      }
    }
    saveData();
    rerender();
  }
}

export async function deleteTabGroup(id: string): Promise<void> {
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.tabGroups.remove, {
        id: id as Id<'tabGroups'>,
      });
    } catch (err) {
      console.error('[Store] deleteTabGroup failed:', err);
      throw err;
    }
  } else {
    for (const cat of _categories) {
      if (cat.groupId === id) cat.groupId = undefined;
    }
    _localTabGroups = _localTabGroups.filter((g) => g.id !== id);
    saveData();
    rerender();
  }
}

export async function reorderTabGroup(id: string, order: number): Promise<void> {
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.tabGroups.reorder, {
        id: id as Id<'tabGroups'>,
        order,
      });
    } catch (err) {
      console.error('[Store] reorderTabGroup failed:', err);
      throw err;
    }
  } else {
    const group = _localTabGroups.find((g) => g.id === id);
    if (!group) return;
    group.order = order;
    applyLocalLayoutOrderChange();
  }
}

export async function setCategoryGroup(categoryId: string, groupId: string | null, order?: number): Promise<void> {
  if (_convexActive) {
    const client = requireConvexClient();
    const baseArgs = {
      id: categoryId as Id<'categories'>,
      groupId: groupId ? (groupId as Id<'tabGroups'>) : undefined,
    };

    try {
      if (order !== undefined) {
        await client.mutation(api.categories.setGroup, { ...baseArgs, order });
      } else {
        await client.mutation(api.categories.setGroup, baseArgs);
      }
    } catch (err) {
      console.error('[Store] setCategoryGroup failed:', err);
      throw err;
    }
  } else {
    const cat = _categories.find((c) => c.id === categoryId);
    if (cat) {
      cat.groupId = groupId ?? undefined;
      if (order !== undefined) cat.order = order;
    }
    saveData();
    rerender();
  }
}

export async function mergeTabGroups(sourceId: string, targetId: string): Promise<void> {
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.tabGroups.mergeInto, {
        sourceId: sourceId as Id<'tabGroups'>,
        targetId: targetId as Id<'tabGroups'>,
      });
    } catch (err) {
      console.error('[Store] mergeTabGroups failed:', err);
      throw err;
    }
  } else {
    for (const cat of _categories) {
      if (cat.groupId === sourceId) cat.groupId = targetId;
    }
    _localTabGroups = _localTabGroups.filter((g) => g.id !== sourceId);
    saveData();
    rerender();
  }
}

export async function renameTabGroup(id: string, name: string): Promise<void> {
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.tabGroups.update, {
        id: id as Id<'tabGroups'>,
        name,
      });
    } catch (err) {
      console.error('[Store] renameTabGroup failed:', err);
      throw err;
    }
  } else {
    const group = _localTabGroups.find((g) => g.id === id);
    if (group) group.name = name;
    saveData();
    rerender();
  }
}

export async function eraseAllData(): Promise<void> {
  if (_convexActive) {
    const client = requireConvexClient();
    try {
      await client.mutation(api.bookmarks.eraseAll, {});
    } catch (err) {
      console.error('[Store] eraseAllData failed:', err);
      throw err;
    }
  } else {
    _categories = [];
    saveData();
    rerender();
  }
  // Nothing erased can be brought back, so older entries would only fail.
  clearUndoHistory();
}

function localImportId(id: string, used: Set<string>): string {
  const next = typeof id === 'string' && id && !used.has(id) ? id : crypto.randomUUID();
  used.add(next);
  return next;
}

/**
 * Keep only web links and cut names and titles to the server's limits, so one
 * unusual bookmark (an old local entry, a non-web link) can't fail a whole
 * import or local-to-sync migration.
 */
function sanitizeForImport(data: Category[]): Category[] {
  return data.map(cat => ({
    ...cat,
    name: clampText(cat.name, MAX_NAME_LENGTH) || 'Untitled',
    bookmarks: cat.bookmarks.flatMap((bk) => {
      const url = normalizeWebUrl(bk.url);
      return url ? [{ ...bk, url, title: clampText(bk.title, MAX_TITLE_LENGTH) || url.slice(0, MAX_TITLE_LENGTH) }] : [];
    }),
  }));
}

async function importToSync(client: ConvexClient, data: Category[], replace: boolean, tabGroups: BackupTabGroup[] = []): Promise<void> {
  const safe = sanitizeForImport(data);
  validateSyncImportCount(safe);
  // The server keeps this order and these groups (#57).
  const plan = planImport(safe, tabGroups);
  const groupIndex = new Map(plan.groups.map((g, index) => [g.key, index]));
  const bulkData = plan.categories.map(cat => ({
    name: cat.name,
    ...(cat.groupId ? { group: groupIndex.get(cat.groupId)! } : {}),
    bookmarks: cat.bookmarks.map(b => ({
      title: b.title,
      url: b.url,
      iconPath: b.iconPath ?? undefined,
      importedFavicon: b.importedFavicon,
    })),
  }));
  // Send tab groups only when there are some, so the request stays the same
  // as before for imports without groups.
  const args = { data: bulkData, replace, ...(plan.groups.length ? { tabGroups: plan.groups.map(g => ({ name: g.name })) } : {}) };
  // Oversized arguments can be rejected before the mutation even runs.
  if (getConvexSize([args]) > 16 * 1024 * 1024) throw new ConvexError(IMPORT_CAPACITY);
  await client.mutation(api.bookmarks.importBulk, args);
}

export async function importBulk(data: Category[], replace: boolean, tabGroups: BackupTabGroup[] = []): Promise<void> {
  if (data.length === 0) throw new Error('No categories to import.');
  if (_convexActive) {
    await importToSync(requireConvexClient(), data, replace, tabGroups);
  } else {
    const retained = replace ? [] : _categories;
    const retainedGroups = replace ? [] : _localTabGroups;
    // Keep the backup's groups and order, placed after everything already
    // here when appending (#57).
    // Only web links, with names and titles cut to size (#46).
    const plan = planImport(sanitizeForImport(data), tabGroups);
    const { categories: ordered, groupOrders } = assignImportOrders(plan, maxTopLevelOrder(retained, retainedGroups));
    // Reserve every group id still in use, including ids that existing
    // categories point at although their group is gone: reusing one would
    // pull those categories into the imported group.
    const groupIds = new Set([...retainedGroups.map(g => g.id), ...retained.flatMap(c => (c.groupId ? [c.groupId] : []))]);
    const newGroupId = new Map(plan.groups.map(g => [g.key, localImportId(g.key, groupIds)]));
    const importedGroups = plan.groups.map(g => ({ id: newGroupId.get(g.key)!, name: g.name, order: groupOrders.get(g.key)! }));
    const categoryIds = new Set(retained.map(cat => cat.id));
    const bookmarkIds = new Set(retained.flatMap(cat => cat.bookmarks.map(bk => bk.id)));
    const imported = ordered.map(cat => ({
      ...cat,
      id: localImportId(cat.id, categoryIds),
      groupId: cat.groupId ? newGroupId.get(cat.groupId) : undefined,
      bookmarks: cat.bookmarks.map(bk => ({ ...bk, id: localImportId(bk.id, bookmarkIds) })),
    }));
    const nextCategories = [...retained, ...imported];
    const nextGroups = [...retainedGroups, ...importedGroups];
    // The library is one localStorage value. A quota error leaves both the
    // previous values and the currently rendered library intact.
    const previousGroups = localStorage.getItem(SPEED_DIAL_GROUPS_KEY);
    const groupsValue = JSON.stringify(nextGroups);
    const groupsChanged = groupsValue !== (previousGroups ?? '[]');
    if (groupsChanged) localStorage.setItem(SPEED_DIAL_GROUPS_KEY, groupsValue);
    try {
      persistLibrary(nextCategories);
    } catch (err) {
      if (groupsChanged) {
        if (previousGroups === null) localStorage.removeItem(SPEED_DIAL_GROUPS_KEY);
        else localStorage.setItem(SPEED_DIAL_GROUPS_KEY, previousGroups);
      }
      throw err;
    }
    if (groupsChanged) lastGroupsSnapshot = groupsValue;
    _localTabGroups = nextGroups;
    const layout = buildLocalLayout(nextCategories);
    _categories = nextCategories;
    _layoutItems = layout.layoutItems;
    _tabGroups = layout.tabGroups;
    _snapshotMeta = null;
    try {
      localStorage.removeItem(SPEED_DIAL_SNAPSHOT_META_KEY);
    } catch (err) {
      console.warn('[Store] Could not clear cached sync metadata after local import:', err);
    }
    void maybeCountLocalUser();
  }
}
