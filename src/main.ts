import './styles/main.css';
import { announce, errorMessage } from './utils/announce';
import { renderApp } from './app';
import { initializeData, setRenderCallback, setPreferencesCallback, setPreferencesCollector, activateConvex, getSnapshotCacheMeta, hasConvexHydrated, setSyncWatermark, getCategories, getLayoutItems, flushDeferredLocalPersistence, createBookmark as createStoreBookmark, isConvexMode } from './data/store';
import { applyBookmarkLetterKey, clearBookmarkInitialFilter, getBookmarkInitialFilter, navigateTabbedCategory, renderCategories, renderStartupShell } from './components/categories';
import { createDoublePressDetector } from './features/letter-filter';
import { LETTER_DOUBLE_PRESS_WINDOW } from './utils/interaction-constants';
import { consumeLongPressGuard } from './components/bookmark-card';
import { dragController } from './features/drag-drop';
import { initSizeController } from './components/header';
import { initBookmarkModal, openAddBookmarkModal, openEditBookmarkModal, deleteBookmark } from './components/modals/bookmark-modal';
import { initCategoryModal, openAddCategoryModal, openEditCategoryModal } from './components/modals/category-modal';
import { initSettingsModal, openSettingsModal } from './components/modals/settings-modal';
import { dismissTopModal } from './utils/modal-manager';
import { initScrollbarReveal } from './features/scrollbar-reveal';
import { initConfirmModal, styledAlert, styledConfirm } from './components/modals/confirm-modal';
import { initUploadArea, useFavicon, toggleIconSearch, searchIcons, toggleEmojiSearch, searchEmojis, activateCustomUploadMode } from './components/icon-picker';
import { toggleTheme, syncThemeUI, applyTheme, randomizeAccentHue } from './features/theme';
import { undo, redo, setAfterUndoRedoCallback, runInUndoGroup, clearUndoHistory } from './features/undo';
import { updateCardSize, updatePageWidth, syncPreferencesUI, getCardSize, getPageWidth, applyPreferences, collectPreferences, flushSyncToConvex, cycleBarscale, toggleWireframe, randomizeBarscale, randomizeWireframe, randomizeXY, getWireframe, initBarscaleAndWireframe, getEasterEggs } from './features/preferences';
import { initClerk, getAuthToken, initExtensionBridge, triggerSignIn, getClerkInstance, onLocalModeChosen } from './auth/clerk';
import { initConvexClient, setConvexAuth, getConvexClient } from './data/convex-client';
import { getAppMode, setAppMode } from './data/local-storage';
import { isWebUrl } from './utils/web-url';
import { showWelcomeGate, hideWelcomeGate } from './components/welcome-gate';
import { seedLocalDefaults, clearSyncCache, deactivateConvex, endAccountSession, handleConvexAuthChange, restoreLocalLibrary, setAsideLocalLibrary, setCacheOwner, setLocalHandOff, LOCAL_LIBRARY_STORAGE_KEYS, reloadLocalLibraryFromStorage } from './data/store';
import { ackLocalQuickSaves, initExtensionDetection, onExtensionInstalled, onLocalQuickSave, requestExtensionLocalData, requestLocalQuickSaves, syncExtensionLocalSnapshot } from './utils/extension-bridge';
import type { BridgeLocalQuickSave, BridgeLocalSnapshot } from './shared/bridge-types';
import { api } from '../convex/_generated/api';
import { shouldRenderSnapshotCache } from './utils/snapshot-watermark';

// Generate noise texture once (replaces SVG feTurbulence — cheaper to render)
{
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(128, 128);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = (Math.random() * 255) | 0;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  document.documentElement.style.setProperty('--noise-texture', `url(${c.toDataURL('image/png')})`);
}

// Global error handlers — catch unhandled errors and promise rejections
window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason);
});
window.onerror = (_message, _source, _lineno, _colno, error) => {
  console.error('Uncaught error:', error);
};

// Detect extension early (before auth) to catch BB_EXT_INSTALLED at document_idle
initExtensionDetection();

let appDataInitialized = false;
onExtensionInstalled(() => {
  if (!appDataInitialized) return;
  void syncLocalQuickSaveStateFromExtension();
});
// A "save now" message is only a hint: the save itself is read back from the
// extension's pending queue, never taken from the message.
onLocalQuickSave(() => {
  if (!appDataInitialized) return;
  void importPendingLocalQuickSaves();
});
window.addEventListener('hashchange', () => {
  if (!appDataInitialized) return;
  void handleLocalQuickSaveHash();
});

// Local mode with the app open in two tabs: follow the other tab's saves
// (#54). The storage event only fires in the tabs that didn't write.
window.addEventListener('storage', (event) => {
  // Use this tab's own mode: localStorage.clear() in another tab also removes
  // the stored appMode, and that clear must still reach this tab.
  if (!appDataInitialized || isConvexMode()) return;
  if (event.key !== null && !LOCAL_LIBRARY_STORAGE_KEYS.includes(event.key)) return;
  reloadLocalLibraryFromStorage();
});

// Offline app shell (#60): production builds only, so the dev server never
// serves stale modules. Convex and Clerk traffic is never cached (public/sw.js).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('[Offline] Service worker registration failed:', err);
    });
  }, { once: true });
}

// "Use locally instead" brings back this device's own local library, never
// a cached account library.
onLocalModeChosen(() => {
  restoreLocalLibrary();
});

// Render the HTML shell
renderApp();

// Initialize all modal event listeners
initBookmarkModal();
initCategoryModal();
initScrollbarReveal();
initSettingsModal();
initConfirmModal();
initUploadArea();

// Wire header action buttons
document.getElementById('add-category-btn')!.addEventListener('click', () => openAddCategoryModal());
document.getElementById('theme-toggle-btn')!.addEventListener('click', () => {
  toggleTheme();
  syncWireframeBtnState();
});
document.getElementById('settings-btn')!.addEventListener('click', openSettingsModal);
document.getElementById('barscale-btn')!.addEventListener('click', cycleBarscale);
document.getElementById('wireframe-btn')!.addEventListener('click', () => {
  toggleWireframe();
  syncWireframeBtnState();
});

// Easter eggs on brand text — responsive (mobile taps full words, desktop taps individual letters)
const isMobileQuery = window.matchMedia('(max-width: 768px)');

// The category/tab markup and grid columns are selected in JavaScript, so a
// CSS media-query transition alone is not enough. Rebuild the responsive
// structure whenever the viewport crosses the mobile breakpoint.
isMobileQuery.addEventListener('change', () => {
  if (!appDataInitialized) return;
  initBarscaleAndWireframe();
  syncWireframeBtnState();
  dragController.requestRender(renderCategories);
});

function syncWireframeBtnState(): void {
  const isWF = document.documentElement.hasAttribute('data-wireframe');
  document.getElementById('wireframe-btn')?.classList.toggle('wireframe-active', isWF);
  document.getElementById('mobile-wireframe-btn')?.classList.toggle('wireframe-active', isWF);
}

// Desktop easter eggs (u / r letters)
document.getElementById('brand-u')?.addEventListener('click', (e) => {
  if (!getEasterEggs() || isMobileQuery.matches) return;
  e.stopPropagation();
  randomizeAccentHue();
});
document.getElementById('brand-r')?.addEventListener('click', (e) => {
  if (!getEasterEggs() || isMobileQuery.matches) return;
  e.stopPropagation();
  runInUndoGroup(() => {
    randomizeAccentHue();
    randomizeBarscale();
    randomizeWireframe();
  });
  syncWireframeBtnState();
});

// Mobile easter eggs (full words "Brute" / "Bookmarks")
document.getElementById('brand-brute')?.addEventListener('click', () => {
  if (!getEasterEggs() || !isMobileQuery.matches) return;
  randomizeAccentHue();
});
document.getElementById('brand-bookmarks')?.addEventListener('click', () => {
  if (!getEasterEggs() || !isMobileQuery.matches) return;
  runInUndoGroup(() => {
    randomizeAccentHue();
    randomizeBarscale();
    randomizeWireframe();
  });
  syncWireframeBtnState();
});

// Wire icon picker buttons
document.getElementById('use-favicon-btn')!.addEventListener('click', useFavicon);
document.getElementById('search-wikimedia-btn')!.addEventListener('click', toggleIconSearch);
document.getElementById('use-emoji-btn')!.addEventListener('click', toggleEmojiSearch);
document.getElementById('upload-custom-btn')!.addEventListener('click', activateCustomUploadMode);
document.getElementById('icon-search-btn')!.addEventListener('click', searchIcons);
document.getElementById('emoji-search-query')!.addEventListener('input', searchEmojis);
// The search boxes sit inside the bookmark form: Enter must search, not save
// and close the form (#56).
document.getElementById('icon-search-query')!.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  searchIcons();
});
document.getElementById('emoji-search-query')!.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') e.preventDefault();
});
// Wikimedia and emoji results are role="button" divs: Enter and Space pick them.
for (const id of ['icon-results', 'emoji-results']) {
  document.getElementById(id)!.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const result = (e.target as HTMLElement).closest<HTMLElement>('.icon-result');
    if (!result || result !== e.target) return;
    e.preventDefault();
    result.click();
  });
}

// Delegate click events from dynamically rendered content
document.getElementById('categories-container')!.addEventListener('click', (e) => {
  if (consumeLongPressGuard()) return;
  const target = e.target as HTMLElement;

  // Category edit button
  const categoryEditBtn = target.closest('.category-edit-btn') as HTMLElement | null;
  if (categoryEditBtn) {
    const groupId = categoryEditBtn.dataset.groupId;
    if (groupId && (e.ctrlKey || e.metaKey)) {
      openAddCategoryModal(groupId);
      return;
    }

    let categoryId = categoryEditBtn.dataset.categoryId;
    if (categoryId && (e.ctrlKey || e.metaKey)) {
      openAddCategoryModal(undefined, categoryId);
      return;
    }

    if (!categoryId) {
      // Tab group: resolve from the currently active tab
      const activeTab = categoryEditBtn.closest('.tab-group')?.querySelector('.tab-active') as HTMLElement | null;
      categoryId = activeTab?.dataset.tabCategoryId;
    }
    if (categoryId) openEditCategoryModal(categoryId);
    return;
  }

  // Add bookmark button
  const addBookmarkCard = target.closest('[data-action="add-bookmark"]') as HTMLElement | null;
  if (addBookmarkCard) {
    openAddBookmarkModal(addBookmarkCard.dataset.categoryId!);
    return;
  }

  // Bookmark action button: edit, or delete while Ctrl/Cmd is held
  const editBookmarkBtn = target.closest('[data-action="edit-bookmark"]') as HTMLElement | null;
  if (editBookmarkBtn) {
    e.stopPropagation();
    const { categoryId, bookmarkId } = editBookmarkBtn.dataset;
    if (e.ctrlKey || e.metaKey) {
      deleteBookmark(categoryId!, bookmarkId!);
    } else {
      openEditBookmarkModal(categoryId!, bookmarkId!);
    }
    return;
  }
});

// The "+ Add" card is a div with role="button"; give it the keys a button has.
document.getElementById('categories-container')!.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const addCard = (e.target as HTMLElement).closest('[data-action="add-bookmark"]') as HTMLElement | null;
  if (!addCard || addCard !== e.target) return;
  e.preventDefault();
  openAddBookmarkModal(addCard.dataset.categoryId!);
});

/** Undo or redo with feedback: announced for screen readers, failures shown. */
function runHistoryStep(direction: 'undo' | 'redo'): void {
  const label = direction === 'undo' ? 'Undo' : 'Redo';
  void (direction === 'undo' ? undo() : redo()).then((done) => {
    announce(done ? (direction === 'undo' ? 'Undone' : 'Redone') : `Nothing to ${direction}`);
  }, (err) => {
    console.error(`[${label}] failed:`, err);
    announce(`${label} failed`);
    void styledAlert(`Couldn't ${direction} that change (${errorMessage(err)}). It was removed from the history, so the next ${label} goes further back.`, label);
  });
}

function syncControlAddMode(active: boolean): void {
  document.body.classList.toggle('control-add-mode', active);
  document.querySelectorAll<HTMLElement>('.tab-group-action-btn').forEach((button) => {
    button.title = active
      ? button.dataset.groupId ? 'Add tab to this group' : 'Add tab beside this category'
      : button.dataset.groupId ? 'Edit tab. Hold Ctrl to add a tab' : 'Edit category. Hold Ctrl to add a tab';
    // Keep the accessible name in step with what a click will do.
    if (active) {
      button.dataset.editLabel ??= button.getAttribute('aria-label') ?? '';
      button.setAttribute('aria-label', button.title);
    } else if (button.dataset.editLabel !== undefined) {
      button.setAttribute('aria-label', button.dataset.editLabel);
      delete button.dataset.editLabel;
    }
  });
  document.querySelectorAll<HTMLElement>('.bookmark-action-btn').forEach((button) => {
    button.title = active ? 'Delete bookmark' : 'Edit bookmark. Hold Ctrl to delete';
    button.setAttribute('aria-label', active ? 'Delete bookmark' : 'Edit bookmark');
  });
}

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.key === 'Control' || e.key === 'Meta') syncControlAddMode(true);

  const target = e.target as HTMLElement;

  // Undo/Redo — skip when typing in form inputs
  const tag = target.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      if (e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        runHistoryStep('undo');
        return;
      }
      if ((e.key === 'z' && e.shiftKey) || (e.key === 'y' && !e.shiftKey)) {
        e.preventDefault();
        runHistoryStep('redo');
        return;
      }
    }
  }

  if (shouldHandleTabNavigationShortcut(e)) {
    const direction = getKeyboardTabDirection(e);
    if (direction && navigateTabbedCategory(direction)) {
      e.preventDefault();
      return;
    }
  }

  if (shouldHandleBookmarkLetterFilter(e)) {
    const filterLetter = getKeyboardFilterLetter(e);
    if (filterLetter) {
      // Held keys auto-repeat; only a fresh press should toggle or double-tap
      if (!e.repeat) applyBookmarkLetterKey(filterLetter, isLetterDoublePress(filterLetter, e.timeStamp));
      e.preventDefault();
      return;
    }
  }

  if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    toggleTheme();
    syncWireframeBtnState();
    return;
  }

  if (shouldClearBookmarkLetterFilter(e) && clearBookmarkInitialFilter()) {
    e.preventDefault();
    return;
  }

  if (e.key === 'Escape') {
    dismissTopModal();
  }
});

document.addEventListener('keyup', (e) => {
  if (e.key === 'Control' || e.key === 'Meta') syncControlAddMode(false);
});

window.addEventListener('blur', () => syncControlAddMode(false));

// Key events never reach an unfocused window, but pointer events still carry
// modifier state, so hovering with Ctrl/Cmd held works without focusing the page.
document.addEventListener('pointermove', (e) => {
  const active = e.ctrlKey || e.metaKey;
  if (active !== document.body.classList.contains('control-add-mode')) syncControlAddMode(active);
});

function isEditableShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function hasActiveModal(): boolean {
  return document.querySelector('.modal.active, .welcome-gate.active') !== null;
}

function shouldHandleTabNavigationShortcut(e: KeyboardEvent): boolean {
  // A focused control (size slider, reorder handle) already used the arrow.
  return !e.defaultPrevented
    && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey
    && !isEditableShortcutTarget(e.target)
    && !hasActiveModal()
    && !dragController.active;
}

function getKeyboardTabDirection(e: KeyboardEvent): 'forward' | 'backward' | null {
  if (e.key === 'ArrowRight') return 'forward';
  if (e.key === 'ArrowLeft') return 'backward';

  return null;
}

function normalizeKeyboardLetter(key: string): string | null {
  if (key.length !== 1) return null;
  const normalized = key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /^[a-z]$/.test(normalized) ? normalized : null;
}

function shouldHandleBookmarkLetterFilter(e: KeyboardEvent): boolean {
  return !e.ctrlKey && !e.metaKey && !e.altKey
    && !isEditableShortcutTarget(e.target)
    && !hasActiveModal()
    && !dragController.active
    && normalizeKeyboardLetter(e.key) !== null;
}

// Pressing the same letter twice quickly opens the flat view across all categories
const isLetterDoublePress = createDoublePressDetector(LETTER_DOUBLE_PRESS_WINDOW);

function getKeyboardFilterLetter(e: KeyboardEvent): string | null {
  return normalizeKeyboardLetter(e.key);
}

function shouldClearBookmarkLetterFilter(e: KeyboardEvent): boolean {
  return getBookmarkInitialFilter() !== null
    && !isEditableShortcutTarget(e.target)
    && !hasActiveModal()
    && !dragController.active
    && (e.key === 'Escape' || e.key === 'Backspace');
}

let lastMouseTabNavigation = 0;

function handleMouseTabNavigation(e: MouseEvent): void {
  if (!shouldHandleMouseTabNavigation(e)) return;

  e.preventDefault();
  e.stopPropagation();

  const now = performance.now();
  if (now - lastMouseTabNavigation < 120) return;
  lastMouseTabNavigation = now;

  if (!navigateTabbedCategory(e.button === 4 ? 'forward' : 'backward')) {
    lastMouseTabNavigation = 0;
  }
}

function shouldHandleMouseTabNavigation(e: MouseEvent): boolean {
  return (e.button === 3 || e.button === 4)
    && !isEditableShortcutTarget(e.target)
    && !hasActiveModal()
    && !dragController.active
    && document.querySelector('.tab-group') !== null;
}

document.addEventListener('mousedown', (e) => {
  if (shouldHandleMouseTabNavigation(e)) {
    e.preventDefault();
  }
}, { capture: true });
document.addEventListener('mouseup', handleMouseTabNavigation, { capture: true });
document.addEventListener('auxclick', handleMouseTabNavigation, { capture: true });

// Flush preferences to Convex when leaving the page (prevents lost saves on refresh)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushDeferredLocalPersistence();
  if (document.visibilityState === 'hidden') flushSyncToConvex();
});

// Wire mobile toolbar buttons
function wireMobileToolbar(): void {
  document.getElementById('mobile-add-btn')?.addEventListener('click', () => openAddCategoryModal());
  document.getElementById('mobile-theme-btn')?.addEventListener('click', () => {
    toggleTheme();
    syncWireframeBtnState();
  });
  document.getElementById('mobile-settings-btn')?.addEventListener('click', openSettingsModal);
  document.getElementById('mobile-wireframe-btn')?.addEventListener('click', () => {
    toggleWireframe();
    syncWireframeBtnState();
  });
}

// Wire avatar buttons to trigger sign-in when in local mode
function wireAvatarSignIn(): void {
  for (const id of ['clerk-user-button', 'mobile-avatar-btn']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.style.cursor = 'pointer';
    // In local mode the avatar is a sign-in button; make it one for keyboards.
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', 'Sign in to sync across devices');
    const start = () => {
      if (getAppMode() !== 'local') return;
      if (document.getElementById('auth-overlay')) return;
      upgradeToSync();
    };
    el.addEventListener('click', start);
    el.addEventListener('keydown', (e) => {
      // Only the wrapper itself: once Clerk's own button is mounted inside it
      // (after signing in), its key presses must reach that button.
      if (e.target !== el || getAppMode() !== 'local') return;
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      start();
    });
  }
}

const STARTUP_WATERMARK_TIMEOUT_MS = 450;
let startupMetricsLogged = false;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(null);
      });
  });
}

function markStartup(name: string): void {
  performance.mark(name);
}

function measureStartup(name: string, start: string, end: string): void {
  try {
    performance.measure(name, start, end);
  } catch {
    // ignore missing marks
  }
}

function logStartupMetrics(): void {
  if (startupMetricsLogged) return;
  startupMetricsLogged = true;
  const metrics = performance
    .getEntriesByType('measure')
    .filter((e) => e.name.startsWith('bb:start:'))
    .map((e) => `${e.name}=${Math.round(e.duration)}ms`);
  if (metrics.length) {
    console.log('[Startup]', metrics.join(' | '));
  }
}

function hasRenderableSyncSnapshot(): boolean {
  if (!getSnapshotCacheMeta()) return false;
  return getCategories().length > 0 || getLayoutItems().length > 0;
}

function markCacheRender(): void {
  markStartup('bb:start:cache-render');
  measureStartup('bb:start:time-to-cache-render', 'bb:start:init', 'bb:start:cache-render');
  logStartupMetrics();
}

function publishLocalSnapshotToExtension(): void {
  if (getAppMode() !== 'local') return;
  syncExtensionLocalSnapshot(getCategories());
}

// Applying saves to the library runs one batch at a time. Requests to the
// extension stay outside this queue, so a slow or missing extension never
// holds up a save the user just accepted.
let localQuickSaveQueue: Promise<void> = Promise.resolve();

function runQuickSaveTask(task: () => Promise<void>): Promise<void> {
  const run = localQuickSaveQueue.then(task, task);
  localQuickSaveQueue = run.catch(() => {});
  return run;
}
const QUICK_SAVE_CONFIRM_TIMEOUT_MS = 1500;

function readLocalQuickSaveFromHash(): BridgeLocalQuickSave | null {
  const marker = '#bb-quick-save=';
  if (!window.location.hash.startsWith(marker)) return null;
  try {
    const raw = decodeURIComponent(window.location.hash.slice(marker.length));
    const save = JSON.parse(raw) as Partial<BridgeLocalQuickSave>;
    if (
      typeof save.id !== 'string'
      || typeof save.categoryId !== 'string'
      || typeof save.title !== 'string'
      || typeof save.url !== 'string'
      || typeof save.createdAt !== 'number'
    ) {
      return null;
    }
    return {
      id: save.id,
      categoryId: save.categoryId,
      categoryName: typeof save.categoryName === 'string' ? save.categoryName : undefined,
      title: save.title,
      url: save.url,
      createdAt: save.createdAt,
    };
  } catch {
    return null;
  }
}

function clearLocalQuickSaveHash(): void {
  if (!window.location.hash.startsWith('#bb-quick-save=')) return;
  history.replaceState(null, document.title, `${window.location.pathname}${window.location.search}`);
}

/**
 * Quick Saves from the extension only ever land in an existing local library.
 * Nothing on this path may change the app mode: any website can link to the
 * app with a #bb-quick-save hash.
 */
function isLocalQuickSaveMode(): boolean {
  return getAppMode() === 'local' && !isConvexMode();
}

async function importExtensionLocalSnapshot(snapshot: BridgeLocalSnapshot | null): Promise<void> {
  if (!isLocalQuickSaveMode() || !snapshot) return;

  for (const snapshotCategory of snapshot.categories) {
    const category = getCategories().find((item) => item.id === snapshotCategory.id);
    if (!category) continue;

    for (const snapshotBookmark of snapshotCategory.bookmarks) {
      if (!isWebUrl(snapshotBookmark.url)) continue;
      const normalizedUrl = snapshotBookmark.url.replace(/\/+$/, '').toLowerCase();
      const alreadySaved = category.bookmarks.some((bookmark) => (
        bookmark.id === snapshotBookmark.id
        || bookmark.url.replace(/\/+$/, '').toLowerCase() === normalizedUrl
      ));
      if (!alreadySaved) {
        await createStoreBookmark(category.id, snapshotBookmark.title, snapshotBookmark.url, snapshotBookmark.iconPath ?? null, snapshotBookmark.importedFavicon);
      }
    }
  }
}

/** Quick Save IDs applied in this page session. */
const importedQuickSaveIds = new Set<string>();

/**
 * Compare links the way browsers do: scheme and host are case-insensitive,
 * the path, query and fragment are not (hash-routed apps and anchors are
 * distinct pages). Trailing slashes on the path are ignored.
 */
function normalizeQuickSaveUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}${parsed.hash}`;
  } catch {
    return url.replace(/\/+$/, '');
  }
}

function isUrlInLibrary(url: string): boolean {
  const normalized = normalizeQuickSaveUrl(url);
  return getCategories().some((category) => category.bookmarks.some((bookmark) => (
    normalizeQuickSaveUrl(bookmark.url) === normalized
  )));
}

function importLocalQuickSaves(saves: BridgeLocalQuickSave[]): Promise<void> {
  return runQuickSaveTask(() => applyLocalQuickSaves(saves));
}

async function applyLocalQuickSaves(saves: BridgeLocalQuickSave[]): Promise<void> {
  if (!isLocalQuickSaveMode() || saves.length === 0) return;
  try {
    const appliedIds: string[] = [];
    for (const save of saves) {
      if (!isWebUrl(save.url)) {
        // Drop it from the extension queue too, so it isn't offered again.
        appliedIds.push(save.id);
        continue;
      }
      const categories = getCategories();
      const category = categories.find((item) => item.id === save.categoryId)
        ?? categories.find((item) => save.categoryName && item.name === save.categoryName)
        ?? categories[0];
      if (!category) {
        console.warn('[Local Quick Save] No local category available for save', save);
        continue;
      }
      const normalizedUrl = normalizeQuickSaveUrl(save.url);
      const alreadySaved = category.bookmarks.some((bookmark) => (
        normalizeQuickSaveUrl(bookmark.url) === normalizedUrl
      ));
      if (!alreadySaved) {
        await createStoreBookmark(category.id, save.title, save.url, null);
      }
      appliedIds.push(save.id);
      importedQuickSaveIds.add(save.id);
    }

    ackLocalQuickSaves(appliedIds);
    publishLocalSnapshotToExtension();
  } catch {
    // The extension may not be installed, or may have been reloaded.
  }
}

/**
 * The Quick Save popup opens or updates an app tab with #bb-quick-save=<save>
 * after queueing the save in the extension. The hash is untrusted (any site
 * can link here), so it only prompts the app to read the extension's queue.
 * A save the extension doesn't confirm needs the user's explicit OK.
 */
async function handleLocalQuickSaveHash(): Promise<void> {
  const save = readLocalQuickSaveFromHash();
  clearLocalQuickSaveHash();
  if (!save || !isLocalQuickSaveMode() || !isWebUrl(save.url)) return;

  // The extension answers within milliseconds when it is there. Without it,
  // fall back to asking the user instead of waiting for the bridge timeout.
  const confirmed = await withTimeout(requestLocalQuickSaves(), QUICK_SAVE_CONFIRM_TIMEOUT_MS) ?? [];
  // Whatever the extension has queued is genuine, whether or not it matches.
  if (confirmed.length > 0) await importLocalQuickSaves(confirmed);

  // The extension's "save now" message usually imports and acknowledges the
  // save before the hash arrives, so an empty queue is normal. Only ask about
  // a save that hasn't already landed.
  if (importedQuickSaveIds.has(save.id) || isUrlInLibrary(save.url)) return;

  const host = new URL(save.url).host;
  const title = save.title.trim().slice(0, 200) || host;
  const accepted = await styledConfirm(
    `Add "${title}" (${host}) to your bookmarks?`,
    'Add Quick Save',
    'Add',
    'Ignore',
  );
  if (accepted && isLocalQuickSaveMode()) {
    await importLocalQuickSaves([save]);
  }
}

async function importPendingLocalQuickSaves(): Promise<void> {
  if (!isLocalQuickSaveMode()) return;
  try {
    const saves = await requestLocalQuickSaves();
    await importLocalQuickSaves(saves);
  } catch {
    // The extension may not be installed, or may have been reloaded.
  }
}

async function syncLocalQuickSaveStateFromExtension(): Promise<void> {
  if (!isLocalQuickSaveMode()) return;
  try {
    const { snapshot, pending } = await requestExtensionLocalData();
    await runQuickSaveTask(async () => {
      await importExtensionLocalSnapshot(snapshot);
      await applyLocalQuickSaves(pending);
    });
    publishLocalSnapshotToExtension();
  } catch {
    publishLocalSnapshotToExtension();
  }
}

async function maybeRenderSyncCache(
  convexClient: NonNullable<ReturnType<typeof initConvexClient>>,
  cacheAlreadyRendered: boolean,
): Promise<void> {
  const localMeta = getSnapshotCacheMeta();
  if (!localMeta) return;

  markStartup('bb:start:watermark:request');
  const watermark = await withTimeout(
    convexClient.query(api.syncMeta.getWatermark, {}),
    STARTUP_WATERMARK_TIMEOUT_MS,
  );

  if (!watermark) {
    markStartup('bb:start:watermark:timeout');
    measureStartup('bb:start:watermark-latency', 'bb:start:init', 'bb:start:watermark:timeout');
    return;
  }

  markStartup('bb:start:watermark:response');
  measureStartup('bb:start:watermark-latency', 'bb:start:init', 'bb:start:watermark:response');

  if (watermark.source === 'watermark') {
    setSyncWatermark(watermark);
  }

  if (cacheAlreadyRendered) return;
  if (!shouldRenderSnapshotCache(localMeta, watermark)) return;
  if (hasConvexHydrated()) return;

  renderCategories();
  markCacheRender();
}

// Initialize app data and render
async function init(): Promise<void> {
  markStartup('bb:start:init');

  let firstLiveRenderMeasured = false;
  // Wire callbacks so Convex subscriptions can trigger re-renders
  // Route subscription re-renders through DragController so DOM isn't
  // destroyed mid-drag (would release pointer capture and break the drag).
  setRenderCallback(() => {
    if (!firstLiveRenderMeasured && hasConvexHydrated()) {
      firstLiveRenderMeasured = true;
      markStartup('bb:start:live-render');
      measureStartup('bb:start:time-to-live-render', 'bb:start:init', 'bb:start:live-render');
      logStartupMetrics();
    }
    publishLocalSnapshotToExtension();
    dragController.requestRender(renderCategories);
  });
  setPreferencesCallback((prefs) => {
    applyTheme(prefs.theme, prefs.accentColorDark, prefs.accentColorLight);
    applyPreferences(prefs, renderCategories);
    syncWireframeBtnState();
  });
  setPreferencesCollector(collectPreferences);

  // Load bookmarks first — don't wait for auth
  await initializeData();
  appDataInitialized = true;
  void handleLocalQuickSaveHash();

  // Register post-undo/redo UI sync
  setAfterUndoRedoCallback(() => {
    syncWireframeBtnState();
    (window as any).__refreshSizeHandle?.();
  });

  // Sync UI controls with restored preferences
  syncThemeUI();
  syncPreferencesUI();
  initBarscaleAndWireframe();
  if (getWireframe()) {
    syncWireframeBtnState();
  }

  const mode = getAppMode();
  if (mode === 'sync') {
    // A cached account library is shown only once Clerk confirms who is
    // signed in (startConvex below). Until then, the loading shell.
    renderStartupShell();
    markStartup('bb:start:shell-render');
    measureStartup('bb:start:time-to-shell-render', 'bb:start:init', 'bb:start:shell-render');
  } else {
    renderCategories();
    markStartup('bb:start:local-render');
    measureStartup('bb:start:time-to-local-render', 'bb:start:init', 'bb:start:local-render');
  }

  // Apply saved settings
  updateCardSize(getCardSize());
  updatePageWidth(getPageWidth());

  // Initialize the 2D size controller
  initSizeController();

  // Wire mobile toolbar buttons
  wireMobileToolbar();

  if (mode === null) {
    // First visit — show welcome gate
    const choice = await showWelcomeGate();
    setAppMode(choice);
    hideWelcomeGate();

    if (choice === 'local') {
      seedLocalDefaults();
      void syncLocalQuickSaveStateFromExtension();
      wireAvatarSignIn();
      return;
    }
    // choice === 'sync' — fall through to Clerk init
  } else if (mode === 'local') {
    // Local mode — skip Clerk entirely
    void syncLocalQuickSaveStateFromExtension();
    wireAvatarSignIn();
    return;
  }

  // Sync mode — initialize auth
  initClerk().then((clerk) => {
    if (!clerk) return;

    // Account data leaves this browser when nobody is signed in at load (a
    // previous session ended). Another tab may have switched this browser to
    // local mode meanwhile; then the stored library is local data, keep it.
    if (!clerk.user && getAppMode() === 'sync') clearSyncCache();
    watchAccount(clerk);

    const startConvex = (userId: string) => {
      // Another tab may have switched this browser to local mode while Clerk
      // was loading; then the stored library is local data, leave it alone.
      if (getAppMode() !== 'sync') return;
      // Drops a cache written for another account before anything uses it.
      setCacheOwner(userId);
      if (getConvexClient()) return; // Already initialized
      // The owner is confirmed: the cached library can be shown now.
      const cacheRendered = hasRenderableSyncSnapshot() && !hasConvexHydrated();
      if (cacheRendered) {
        renderCategories();
        markCacheRender();
      }
      const convexClient = initConvexClient();
      if (convexClient) {
        setConvexAuth(getConvexToken, handleConvexAuthChange);
        void maybeRenderSyncCache(convexClient, cacheRendered);
        activateConvex();
      }
      initExtensionBridge();
    };

    if (clerk.user) {
      // Already signed in — activate immediately
      startConvex(clerk.user.id);
    } else {
      // Not signed in — wait for sign-in via overlay
      const unsub = clerk.addListener(({ user }) => {
        if (user && getAppMode() === 'sync') {
          unsub?.();
          startConvex(user.id);
        }
      });
    }
  });
}

function getConvexToken(forceRefresh: boolean): Promise<string | null> {
  return getAuthToken({ template: 'convex', skipCache: forceRefresh });
}

type ClerkLike = NonNullable<ReturnType<typeof getClerkInstance>>;
let accountWatchInstalled = false;

/**
 * Keep the cached account library tied to the signed-in account for the life
 * of the page. Signing out removes it at once; switching to another account
 * removes it and reloads, so nothing of the previous account stays on screen
 * or in Convex subscriptions.
 */
function watchAccount(clerk: ClerkLike): void {
  if (accountWatchInstalled) return;
  accountWatchInstalled = true;
  let currentUserId: string | null = clerk.user?.id ?? null;
  let sessionEndedInThisPage = false;
  clerk.addListener(({ user }) => {
    const nextUserId = user?.id ?? null;
    if (nextUserId === currentUserId) return;
    const previousUserId = currentUserId;
    currentUserId = nextUserId;
    if (previousUserId) {
      // Sign-out or switch: always stop the old subscriptions; drop the
      // cached library only while the stored data is still account data.
      if (getAppMode() === 'sync') {
        endAccountSession();
      } else {
        // Another tab switched this browser to local mode and restored the
        // device library. Stop the account session and start again from that
        // library, so the account's bookmarks are neither shown nor saved
        // over it (#40).
        deactivateConvex();
        window.location.reload();
        return;
      }
      sessionEndedInThisPage = true;
    }
    if (getAppMode() !== 'sync') return;
    // A new session after one ended in this page starts from a fresh load.
    if (nextUserId && sessionEndedInThisPage) window.location.reload();
  });
}

/**
 * Upgrade from local mode to sync mode.
 * Called from settings modal when a local user wants to sign up.
 */
/** After signing in, the avatar wrappers stop being local sign-in buttons. */
function unwireAvatarSignIn(): void {
  for (const id of ['clerk-user-button', 'mobile-avatar-btn']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.removeAttribute('tabindex');
    el.removeAttribute('role');
    el.removeAttribute('aria-label');
    el.style.cursor = '';
  }
}

export async function upgradeToSync(): Promise<void> {
  // Keep the local library under its own key: the account's cache takes over
  // speedDialData, and rebuild() offers to add the local bookmarks.
  // A reorder may still be waiting to be saved: include it in the copy.
  flushDeferredLocalPersistence();
  try {
    setAsideLocalLibrary();
  } catch (err) {
    console.error('[Sync] Could not set the local library aside:', err);
    await styledAlert(
      'This browser is out of storage space, so your local bookmarks can\'t be kept safe while you sign in. Free some space (or export a backup from Settings) and try again.',
      'Sign in',
    );
    return;
  }
  setAppMode('sync');

  // Until sign-in completes, local edits also update the set-aside copy, so
  // neither completing nor abandoning sign-in loses them (#40).
  setLocalHandOff(true);
  let signedIn: boolean;
  try {
    signedIn = await triggerSignIn();
  } finally {
    flushDeferredLocalPersistence();
    setLocalHandOff(false);
  }
  if (!signedIn) {
    // User abandoned sign-in — revert to local
    setAppMode('local');
    restoreLocalLibrary();
    return;
  }
  // From here the library belongs to the account: local undo steps must not
  // replay into it.
  clearUndoHistory();

  // Another tab may have picked local mode while this sign-in was open; then
  // the stored library is that tab's local data and must not be replaced.
  if (getAppMode() !== 'sync') return;

  const clerk = getClerkInstance();
  if (clerk?.user) setCacheOwner(clerk.user.id);
  if (clerk) watchAccount(clerk);

  unwireAvatarSignIn();

  // Wire Convex, reusing the client if init()'s sign-in listener made one
  if (getConvexClient() ?? initConvexClient()) {
    setConvexAuth(getConvexToken, handleConvexAuthChange);
  }
  // rebuild() → promptMigration() in store.ts handles pushing localStorage data to Convex
  activateConvex();

  initExtensionBridge();
}

init();
