import { getCategories, getLayoutItems } from '../data/store';
import { focusKey, restoreFocus } from '../utils/focus-restore';
import type { Bookmark, Category, TabGroup } from '../types';
import { getIconUrl, FALLBACK_ICON } from '../utils/icons';
import { escapeHtml } from '../utils/escape-html';
import { getCardGap, getCardSize, getShowCardNames, getShowNameOnHover, getBtnSize, getMobileColumns } from '../features/preferences';
import { handleCardPointerMove, handleCardPointerLeave, initLongPress, initAddCardLongPress, consumeLongPressGuard, openBookmark, shouldOpenBookmarkInNewTab } from './bookmark-card';
import { dragController, initDragListeners, moveBookmarkByKeyboard, moveLayoutItemByKeyboard } from '../features/drag-drop';
import { TAB_SWIPE_THRESHOLD, TAB_SWIPE_VERTICAL_CANCEL } from '../utils/interaction-constants';
import { attachDragTracking } from '../utils/pointer-tracker';
import { nextLetterFilterState, NO_LETTER_FILTER, normalizeInitial, type LetterFilterState } from '../features/letter-filter';

// Cached media query for mobile breakpoint (lazy-init for Node test compat)
let _mobileQuery: MediaQueryList | null = null;
function mobileQuery(): MediaQueryList {
  if (!_mobileQuery) _mobileQuery = window.matchMedia('(max-width: 768px)');
  return _mobileQuery;
}

const ACTIVE_TAB_STORAGE_KEY = 'activeTabPerGroup';

// Track active tab per group so re-renders and reloads return to the last used tab.
const activeTabPerGroup = readStoredActiveTabs();
let letterFilter: LetterFilterState = NO_LETTER_FILTER;
let pointerTabGroupId: string | null = null;
let fallbackTabGroupId: string | null = null;

type TabDirection = 'forward' | 'backward';

/** Set the active tab for a group (called by drag-drop to persist tab switch through re-renders). */
export function setActiveTab(groupId: string, categoryId: string): void {
  activeTabPerGroup.set(groupId, categoryId);
  persistActiveTabs();
  fallbackTabGroupId = groupId;
}

export function getBookmarkInitialFilter(): string | null {
  return letterFilter.letter;
}

/** Apply a letter key press: filter per category, open the flat view on a double press, or clear. */
export function applyBookmarkLetterKey(letter: string, isDoublePress: boolean): void {
  const initial = normalizeInitial(letter);
  if (!initial) return;
  const next = nextLetterFilterState(letterFilter, initial, isDoublePress);
  if (next.letter === letterFilter.letter && next.mode === letterFilter.mode) return;
  letterFilter = next;
  renderCategories();
}

export function clearBookmarkInitialFilter(): boolean {
  if (!letterFilter.letter) return false;
  letterFilter = NO_LETTER_FILTER;
  renderCategories();
  return true;
}

// Guard: init drag listeners only once
let dragListenersInitialized = false;

function getActiveTabId(group: TabGroup): string {
  const stored = activeTabPerGroup.get(group.id);
  if (stored && group.categories.some((c) => c.id === stored)) return stored;
  if (stored) {
    activeTabPerGroup.delete(group.id);
    persistActiveTabs();
  }
  return group.categories[0]?.id ?? '';
}

function readStoredActiveTabs(): Map<string, string> {
  if (typeof window === 'undefined') return new Map();
  try {
    const raw = window.localStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return new Map();
    return new Map(
      Object.entries(parsed)
        .filter((entry): entry is [string, string] => (
          typeof entry[0] === 'string' && typeof entry[1] === 'string'
        )),
    );
  } catch {
    return new Map();
  }
}

function persistActiveTabs(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      ACTIVE_TAB_STORAGE_KEY,
      JSON.stringify(Object.fromEntries(activeTabPerGroup)),
    );
  } catch {
    // Ignore unavailable storage; in-memory tab state still works for this session.
  }
}

function bookmarkMatchesInitialFilter(title: string): boolean {
  if (!letterFilter.letter) return true;
  return normalizeInitial(title) === letterFilter.letter;
}

function rotateToActive(categories: Category[], activeId: string): Category[] {
  const idx = categories.findIndex((c) => c.id === activeId);
  if (idx <= 0) return [...categories];
  return [...categories.slice(idx), ...categories.slice(0, idx)];
}

function getAdjacentTabId(categories: Category[], activeId: string, direction: TabDirection): string | null {
  if (categories.length < 2) return null;
  const idx = categories.findIndex((c) => c.id === activeId);
  if (idx === -1) return null;
  const nextIdx = direction === 'forward'
    ? (idx + 1) % categories.length
    : (idx - 1 + categories.length) % categories.length;
  return categories[nextIdx]?.id ?? null;
}

function markInteractedTabGroup(groupId: string): void {
  fallbackTabGroupId = groupId;
}

function trackPointerTabGroup(groupEl: HTMLElement): void {
  groupEl.addEventListener('pointerenter', () => {
    pointerTabGroupId = groupEl.dataset.groupId ?? null;
  });

  groupEl.addEventListener('pointerleave', () => {
    if (pointerTabGroupId === groupEl.dataset.groupId) {
      pointerTabGroupId = null;
    }
  });
}

function updateTabsA11y(groupEl: HTMLElement, activeCatId: string): void {
  groupEl.querySelectorAll<HTMLElement>('.tab').forEach((tab) => {
    const isActive = tab.dataset.tabCategoryId === activeCatId;
    tab.classList.toggle('tab-active', isActive);
    tab.setAttribute('aria-selected', String(isActive));
    tab.tabIndex = isActive ? 0 : -1;
  });
}

function isVisibleTabGroup(groupEl: HTMLElement): boolean {
  const rect = groupEl.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function resolveNavigationTargetGroup(): HTMLElement | null {
  if (pointerTabGroupId) {
    const pointerGroup = document.querySelector<HTMLElement>(
      `.tab-group[data-group-id="${CSS.escape(pointerTabGroupId)}"]`,
    );
    if (pointerGroup) return pointerGroup;
  }

  const activeEl = document.activeElement;
  if (activeEl instanceof HTMLElement) {
    const focusedGroup = activeEl.closest<HTMLElement>('.tab-group');
    if (focusedGroup) return focusedGroup;
  }

  if (fallbackTabGroupId) {
    const lastGroup = document.querySelector<HTMLElement>(
      `.tab-group[data-group-id="${CSS.escape(fallbackTabGroupId)}"]`,
    );
    if (lastGroup) return lastGroup;
  }

  return Array.from(document.querySelectorAll<HTMLElement>('.tab-group')).find(isVisibleTabGroup) ?? null;
}

export function navigateTabbedCategory(direction: TabDirection): boolean {
  const groupEl = resolveNavigationTargetGroup();
  if (!groupEl) return false;

  const event = new CustomEvent<{ direction: TabDirection }>('bb:navigate-tab', {
    detail: { direction },
    bubbles: false,
    cancelable: true,
  });
  groupEl.dispatchEvent(event);
  return event.defaultPrevented;
}

function wireTabClicks(
  groupEl: HTMLElement,
  switchFn: (catId: string, direction?: 'forward' | 'backward') => void
): void {
  groupEl.querySelectorAll<HTMLElement>('.tab-bar-mobile .tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      markInteractedTabGroup(tab.dataset.groupId!);
      switchFn(tab.dataset.tabCategoryId!);
    });
    tab.addEventListener('focus', () => markInteractedTabGroup(tab.dataset.groupId!));
    tab.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        markInteractedTabGroup(tab.dataset.groupId!);
        switchFn(tab.dataset.tabCategoryId!);
      }
    });
  });
}

function initTabSwipe(
  contentEl: HTMLElement,
  categories: Category[],
  getActive: () => string,
  switchFn: (catId: string, direction?: 'forward' | 'backward') => void
): void {
  let startX = 0;
  let startY = 0;
  let tracking = false;

  contentEl.addEventListener('pointerdown', (e: PointerEvent) => {
    if (!e.isPrimary) return;
    // Don't start swipe tracking if a drag is in progress
    if (dragController.active) return;
    startX = e.clientX;
    startY = e.clientY;
    tracking = true;
    // Capture pointer so swipe tracking continues even if pointer leaves
    // the content area. Skip if starting on a bookmark card — its
    // initLongPress will capture instead, and events still bubble up.
    if (!(e.target as HTMLElement).closest('.bookmark-card')) {
      try { contentEl.setPointerCapture(e.pointerId); } catch { /* ignored */ }
    }
  });

  contentEl.addEventListener('pointermove', (e: PointerEvent) => {
    if (!e.isPrimary || !tracking) return;
    if (dragController.active) { tracking = false; return; }
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    // Vertical scroll intent — cancel swipe tracking and release capture
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > TAB_SWIPE_VERTICAL_CANCEL) {
      tracking = false;
      try { contentEl.releasePointerCapture(e.pointerId); } catch { /* ignored */ }
      return;
    }
    // Horizontal swipe threshold
    if (Math.abs(dx) > TAB_SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
      tracking = false;
      try { contentEl.releasePointerCapture(e.pointerId); } catch { /* ignored */ }
      const activeId = getActive();
      const idx = categories.findIndex((c) => c.id === activeId);
      if (idx === -1) return;
      const len = categories.length;
      const nextIdx = dx < 0
        ? (idx + 1) % len   // swipe left → next
        : (idx - 1 + len) % len; // swipe right → prev
      switchFn(categories[nextIdx].id, dx < 0 ? 'forward' : 'backward');
    }
  });

  contentEl.addEventListener('pointerup', (e: PointerEvent) => {
    tracking = false;
    try { contentEl.releasePointerCapture(e.pointerId); } catch { /* ignored */ }
  });
  contentEl.addEventListener('pointercancel', (e: PointerEvent) => {
    tracking = false;
    try { contentEl.releasePointerCapture(e.pointerId); } catch { /* ignored */ }
  });
}

type GridEntry = { bookmark: Bookmark; categoryId: string; index: number };

function bookmarksGridStyle(currentCardSize: number): string {
  const mobile = mobileQuery().matches;
  const gap = mobile ? getCardGap(60) : getCardGap(currentCardSize);
  const cols = mobile ? `repeat(${getMobileColumns()}, 1fr)` : `repeat(auto-fill, minmax(${currentCardSize}px, 1fr))`;
  return `grid-template-columns: ${cols}; gap: ${gap}px; --btn-size: ${getBtnSize(currentCardSize)}px;`;
}

function renderBookmarkCards(entries: GridEntry[], showCardNames: boolean): string {
  const nameOnHover = getShowNameOnHover();
  return entries
    .map(
      ({ bookmark, categoryId, index }) => `
        <div class="bookmark-card ${!showCardNames ? 'hide-title' : ''}"
             tabindex="0"
             role="link"
             aria-label="${escapeHtml(bookmark.title)}"
             data-bookmark-id="${escapeHtml(bookmark.id)}"
             data-category-id="${escapeHtml(categoryId)}"
             data-index="${index}"
             data-url="${escapeHtml(bookmark.url)}"
             ${nameOnHover ? `title="${escapeHtml(bookmark.title)}"` : ''}>
          <button class="edit-btn bookmark-action-btn" data-action="edit-bookmark" data-category-id="${escapeHtml(categoryId)}" data-bookmark-id="${escapeHtml(bookmark.id)}" title="Edit bookmark. Hold Ctrl to delete" aria-label="Edit bookmark">
            <span class="group-action-icon group-action-edit" aria-hidden="true">✎</span>
            <span class="group-action-icon bookmark-action-delete" aria-hidden="true">×</span>
          </button>
          <img class="bookmark-icon" src="${escapeHtml(getIconUrl(bookmark))}" alt="${escapeHtml(bookmark.title)}" draggable="false" referrerpolicy="no-referrer" loading="lazy">
          <div class="bookmark-title">${escapeHtml(bookmark.title)}</div>
        </div>
      `,
    )
    .join('');
}

function renderBookmarksGrid(category: Category, currentCardSize: number, showCardNames: boolean): string {
  const entries = category.bookmarks
    .map((bookmark, index) => ({ bookmark, categoryId: category.id, index }))
    .filter(({ bookmark }) => bookmarkMatchesInitialFilter(bookmark.title));
  return `
    <div class="bookmarks-grid" data-category-id="${escapeHtml(category.id)}" style="${bookmarksGridStyle(currentCardSize)}">
      ${renderBookmarkCards(entries, showCardNames)}
      ${letterFilter.letter ? '' : `
      <div class="bookmark-card add-bookmark" data-action="add-bookmark" data-category-id="${escapeHtml(category.id)}" role="button" tabindex="0" aria-label="Add bookmark to ${escapeHtml(category.name)}">
        <div class="plus-icon">+</div>
        <div class="add-bookmark-text">Add</div>
      </div>
      `}
    </div>
  `;
}

function wireBookmarkCards(el: HTMLElement, options: { draggable?: boolean } = {}): void {
  const { draggable = true } = options;
  // Fallback icon for broken images (replaces inline onerror)
  el.querySelectorAll<HTMLImageElement>('.bookmark-icon').forEach((img) => {
    img.addEventListener('error', () => { img.src = FALLBACK_ICON; }, { once: true });
  });

  const bookmarkCards = el.querySelectorAll<HTMLElement>('.bookmark-card:not(.add-bookmark)');
  bookmarkCards.forEach((card) => {
    let middleClickHandled = false;

    // Pointer events: long-press (mobile) / immediate drag (desktop) handled in initLongPress
    card.addEventListener('pointermove', handleCardPointerMove);
    card.addEventListener('pointerleave', handleCardPointerLeave);
    // Prevent native browser drag (img/link) from stealing pointer events
    card.addEventListener('dragstart', (e) => e.preventDefault());
    if (draggable) initLongPress(card);

    card.addEventListener('click', (e) => {
      if (consumeLongPressGuard()) return;
      const target = e.target as HTMLElement;
      if (target.closest('[data-action]')) return;
      const url = card.dataset.url;
      if (url) openBookmark(url, { forceNewTab: shouldOpenBookmarkInNewTab(e) });
    });

    card.addEventListener('pointerup', (e) => {
      if (e.button !== 1) return;
      if (consumeLongPressGuard()) return;
      const target = e.target as HTMLElement;
      if (target.closest('[data-action]')) return;
      middleClickHandled = true;
      const url = card.dataset.url;
      if (url) openBookmark(url, { forceNewTab: true });
    });

    card.addEventListener('auxclick', (e) => {
      if (consumeLongPressGuard()) return;
      if (e.button !== 1) return;
      const target = e.target as HTMLElement;
      if (target.closest('[data-action]')) return;
      e.preventDefault();
      if (middleClickHandled) {
        middleClickHandled = false;
        return;
      }
      const url = card.dataset.url;
      if (url) openBookmark(url, { forceNewTab: true });
    });

    card.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.target !== card) return;
      const delta = keyboardMoveDelta(e, true);
      if (delta && draggable) {
        e.preventDefault();
        const { categoryId, bookmarkId } = card.dataset;
        if (categoryId && bookmarkId && moveBookmarkByKeyboard(categoryId, bookmarkId, delta, renderCategories)) {
          refocus(`.bookmark-card[data-bookmark-id="${CSS.escape(bookmarkId)}"]`);
        }
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const url = card.dataset.url;
        if (url) openBookmark(url);
      }
    });
  });

  // Long-press "+" card → undo/redo menu (mobile only)
  const isMobile = mobileQuery().matches;
  if (isMobile) {
    el.querySelectorAll<HTMLElement>('.bookmark-card.add-bookmark').forEach((addCard) => {
      initAddCardLongPress(addCard);
    });
  }
}

/**
 * Alt+Arrow moves the focused item one place: Up/Left earlier, Down/Right
 * later. A drag handle, whose only job is moving, also takes plain arrows.
 */
function keyboardMoveDelta(e: KeyboardEvent, requireAlt: boolean): -1 | 1 | null {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return null;
  if (requireAlt && !e.altKey) return null;
  if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') return -1;
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') return 1;
  return null;
}

/** Focus the re-rendered element after a keyboard move. */
function refocus(selector: string): void {
  document.querySelector<HTMLElement>(selector)?.focus();
}

/** Make a category or tab group drag handle usable from the keyboard. */
function makeHandleKeyboardMovable(handle: HTMLElement, kind: 'category' | 'tabGroup', id: string, name: string): void {
  handle.tabIndex = 0;
  handle.setAttribute('role', 'button');
  handle.setAttribute('aria-label', `Move ${name}. Use the arrow keys to move it up or down.`);
  handle.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown Alt+ArrowUp Alt+ArrowDown');
  handle.dataset.moveKind = kind;
  handle.dataset.moveId = id;
  handle.addEventListener('keydown', (e) => {
    const delta = keyboardMoveDelta(e, false);
    if (!delta) return;
    e.preventDefault();
    if (moveLayoutItemByKeyboard(kind, id, delta)) {
      renderCategories();
      refocus(`.category-drag-handle[data-move-id="${CSS.escape(id)}"]`);
    }
  });
}

/** Wire pointer-based drag on a drag handle (category/tab-group header). */
function initHandleDrag(
  handle: HTMLElement,
  getDragData: () => { kind: 'category' | 'tabGroup'; id: string },
): void {
  attachDragTracking({
    element: handle,
    preventDragStart: true,
    onThresholdExceeded: (e) => {
      if (!dragController.active) {
        dragController.startDrag(e, getDragData(), handle);
      }
    },
  });
}

/** Wire pointer-based drag on a tab (for reorder/ungroup). */
function initTabDrag(tab: HTMLElement): void {
  attachDragTracking({
    element: tab,
    onThresholdExceeded: (e) => {
      if (!dragController.active) {
        dragController.startDrag(e, { kind: 'category', id: tab.dataset.tabCategoryId! }, tab);
      }
    },
  });
}

/** Flat letter view: every bookmark starting with the letter, across all categories. */
function renderFlatLetterView(letter: string, currentCardSize: number, showCardNames: boolean): HTMLElement {
  const entries = getCategories()
    .flatMap((category) => category.bookmarks.map((bookmark, index) => ({ bookmark, categoryId: category.id, index })))
    .filter(({ bookmark }) => bookmarkMatchesInitialFilter(bookmark.title))
    .sort((a, b) => a.bookmark.title.localeCompare(b.bookmark.title, undefined, { sensitivity: 'base' }));

  const viewEl = document.createElement('div');
  viewEl.className = 'category letter-view';
  viewEl.innerHTML = `
    <div class="category-header">
      <div class="tab-bar">
        <div class="category-title">${escapeHtml(letter)}</div>
      </div>
    </div>
    ${entries.length > 0
      ? `<div class="bookmarks-grid" style="${bookmarksGridStyle(currentCardSize)}">${renderBookmarkCards(entries, showCardNames)}</div>`
      : `<div class="empty-state"><p>No bookmarks start with ${escapeHtml(letter.toUpperCase())}</p></div>`}
  `;

  // Cards here don't map to one category's order, so reordering is disabled
  wireBookmarkCards(viewEl, { draggable: false });
  return viewEl;
}

function renderSingleCategory(category: Category, currentCardSize: number, showCardNames: boolean): HTMLElement {
  const categoryEl = document.createElement('div');
  categoryEl.className = 'category';
  categoryEl.dataset.categoryId = category.id;
  categoryEl.innerHTML = `
    <div class="category-header">
      <div class="category-drag-handle" title="Drag to reorder">⠿</div>
      <div class="tab-bar">
        <div class="category-title">
          ${escapeHtml(category.name)}
        </div>
      </div>
      <button class="category-edit-btn tab-group-action-btn" data-category-id="${escapeHtml(category.id)}" title="Edit category. Hold Ctrl to add a tab" aria-label="Edit category ${escapeHtml(category.name)}. Hold Ctrl to add a tab">
        <span class="group-action-icon group-action-edit">✎</span>
        <span class="group-action-icon group-action-add" aria-hidden="true">+</span>
      </button>
    </div>
    ${renderBookmarksGrid(category, currentCardSize, showCardNames)}
  `;

  wireBookmarkCards(categoryEl);

  // Category header drag — handle + title are both drag zones
  const dragData = () => ({ kind: 'category' as const, id: category.id });
  const handle = categoryEl.querySelector('.category-drag-handle') as HTMLElement;
  const title = categoryEl.querySelector('.category-title') as HTMLElement;
  initHandleDrag(handle, dragData);
  makeHandleKeyboardMovable(handle, 'category', category.id, category.name);
  if (title) initHandleDrag(title, dragData);

  return categoryEl;
}

function renderMobileTabGroup(group: TabGroup, currentCardSize: number, showCardNames: boolean): HTMLElement {
  const groupEl = document.createElement('div');
  groupEl.className = 'tab-group tab-group-mobile';
  groupEl.dataset.groupId = group.id;
  trackPointerTabGroup(groupEl);

  const activeTabId = getActiveTabId(group);
  const rotated = rotateToActive(group.categories, activeTabId);

  function tabsHtml(cats: Category[], activeCatId: string): string {
    return cats
      .map(
        (cat) => `
      <div class="tab ${cat.id === activeCatId ? 'tab-active' : ''}"
           role="tab"
           aria-selected="${cat.id === activeCatId}"
           tabindex="${cat.id === activeCatId ? '0' : '-1'}"
           data-tab-category-id="${escapeHtml(cat.id)}"
           data-group-id="${escapeHtml(group.id)}">
        ${escapeHtml(cat.name)}
      </div>
    `,
      )
      .join('');
  }

  groupEl.innerHTML = `
    <div class="tab-group-header">
      <div class="category-drag-handle" title="Drag to reorder">⠿</div>
      <div class="tab-bar tab-bar-mobile" role="tablist">
        <div class="tab-ribbon">${tabsHtml(rotated, activeTabId)}</div>
      </div>
      <button class="category-edit-btn tab-group-action-btn" data-group-id="${escapeHtml(group.id)}" data-action="edit-group" title="Edit tab. Hold Ctrl to add a tab" aria-label="Edit active tab. Hold Ctrl to add a tab">
        <span class="group-action-icon group-action-edit">✎</span>
        <span class="group-action-icon group-action-add" aria-hidden="true">+</span>
      </button>
    </div>
    <div class="tab-content">
      ${group.categories
        .map(
          (cat) => `
        <div class="tab-panel ${cat.id === activeTabId ? 'tab-panel-active' : ''}"
             role="tabpanel"
             data-tab-panel-id="${escapeHtml(cat.id)}">
          ${renderBookmarksGrid(cat, currentCardSize, showCardNames)}
        </div>
      `,
        )
        .join('')}
    </div>
  `;

  let sliding = false;

  function wireTabDrags(): void {
    groupEl.querySelectorAll<HTMLElement>('.tab-bar-mobile .tab').forEach((tab) => {
      initTabDrag(tab);
    });
  }

  function rebuildRibbon(catId: string): void {
    const ribbon = groupEl.querySelector('.tab-ribbon') as HTMLElement;
    const newRotated = rotateToActive(group.categories, catId);
    ribbon.style.transition = 'none';
    ribbon.style.transform = 'translateX(0)';
    ribbon.innerHTML = tabsHtml(newRotated, catId);
    wireTabClicks(groupEl, switchToTab);
    wireTabDrags();
  }

  function switchToTab(catId: string, direction?: 'forward' | 'backward'): void {
    const currentActiveId = getActiveTabId(group);
    if (catId === currentActiveId) return;
    if (sliding) return;

    setActiveTab(group.id, catId);
    try { navigator.vibrate?.(10); } catch { /* ignored */ }

    // Toggle panels immediately
    groupEl.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('tab-panel-active'));
    groupEl.querySelector(`[data-tab-panel-id="${CSS.escape(catId)}"]`)?.classList.add('tab-panel-active');

    const ribbon = groupEl.querySelector('.tab-ribbon') as HTMLElement;
    // No slide when the user asked for reduced motion (#66).
    if (!ribbon || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { rebuildRibbon(catId); return; }

    const dir = direction || 'forward';
    sliding = true;

    if (dir === 'forward') {
      const tabs = Array.from(ribbon.children) as HTMLElement[];
      // Clone departing tabs and append to the end (continuous wrap)
      let offset = 0;
      for (const tab of tabs) {
        if (tab.dataset.tabCategoryId === catId) break;
        offset += tab.offsetWidth;
        const clone = tab.cloneNode(true) as HTMLElement;
        clone.classList.remove('tab-active');
        ribbon.appendChild(clone);
      }
      // Swap active class immediately (no flash at rebuild)
      ribbon.querySelector('.tab-active')?.classList.remove('tab-active');
      ribbon.querySelector(`[data-tab-category-id="${CSS.escape(catId)}"]`)?.classList.add('tab-active');
      // Slide left
      ribbon.style.transition = 'transform 0.25s ease';
      ribbon.style.transform = `translateX(${-offset}px)`;
      ribbon.addEventListener('transitionend', () => {
        rebuildRibbon(catId);
        sliding = false;
      }, { once: true });
      setTimeout(() => { if (sliding) { rebuildRibbon(catId); sliding = false; } }, 300);
    } else {
      // Slide right: rebuild first, then animate from offset to 0
      rebuildRibbon(catId);
      const firstTab = ribbon.children[0] as HTMLElement;
      const firstWidth = firstTab.offsetWidth;
      ribbon.style.transition = 'none';
      ribbon.style.transform = `translateX(${-firstWidth}px)`;
      // Force layout so the browser registers the starting position
      void ribbon.offsetWidth;
      ribbon.style.transition = 'transform 0.25s ease';
      ribbon.style.transform = 'translateX(0)';
      ribbon.addEventListener('transitionend', () => { sliding = false; }, { once: true });
      setTimeout(() => { sliding = false; }, 300);
    }
  }

  wireTabClicks(groupEl, switchToTab);
  wireTabDrags();

  groupEl.addEventListener('bb:navigate-tab', ((e: CustomEvent<{ direction: TabDirection }>) => {
    const activeId = getActiveTabId(group);
    const nextId = getAdjacentTabId(group.categories, activeId, e.detail.direction);
    if (!nextId) return;
    e.preventDefault();
    switchToTab(nextId, e.detail.direction);
  }) as EventListener);

  const contentEl = groupEl.querySelector('.tab-content') as HTMLElement;
  initTabSwipe(contentEl, group.categories, () => getActiveTabId(group), switchToTab);

  wireBookmarkCards(groupEl);

  // Drag handle for the group header
  const handle = groupEl.querySelector('.category-drag-handle') as HTMLElement;
  initHandleDrag(handle, () => ({ kind: 'tabGroup', id: group.id }));
  makeHandleKeyboardMovable(handle, 'tabGroup', group.id, group.name);

  return groupEl;
}

function renderTabGroup(group: TabGroup, currentCardSize: number, showCardNames: boolean): HTMLElement {
  const groupEl = document.createElement('div');
  groupEl.className = 'tab-group';
  groupEl.dataset.groupId = group.id;
  trackPointerTabGroup(groupEl);

  const activeTabId = getActiveTabId(group);

  groupEl.innerHTML = `
    <div class="tab-group-header">
      <div class="category-drag-handle" title="Drag to reorder">⠿</div>
      <div class="tab-bar" role="tablist">
        ${group.categories
          .map(
            (cat) => `
          <div class="tab ${cat.id === activeTabId ? 'tab-active' : ''}"
               role="tab"
               aria-selected="${cat.id === activeTabId}"
               tabindex="${cat.id === activeTabId ? '0' : '-1'}"
               data-tab-category-id="${escapeHtml(cat.id)}"
               data-group-id="${escapeHtml(group.id)}">
            ${escapeHtml(cat.name)}
          </div>
        `,
          )
          .join('')}
      </div>
      <button class="category-edit-btn tab-group-action-btn" data-group-id="${escapeHtml(group.id)}" data-action="edit-group" title="Edit tab. Hold Ctrl to add a tab" aria-label="Edit active tab. Hold Ctrl to add a tab">
        <span class="group-action-icon group-action-edit">✎</span>
        <span class="group-action-icon group-action-add" aria-hidden="true">+</span>
      </button>
    </div>
    <div class="tab-content">
      ${group.categories
        .map(
          (cat) => `
        <div class="tab-panel ${cat.id === activeTabId ? 'tab-panel-active' : ''}"
             role="tabpanel"
             data-tab-panel-id="${escapeHtml(cat.id)}">
          ${renderBookmarksGrid(cat, currentCardSize, showCardNames)}
        </div>
      `,
        )
        .join('')}
    </div>
  `;

  function switchToTab(catId: string): void {
    setActiveTab(group.id, catId);
    updateTabsA11y(groupEl, catId);
    groupEl.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('tab-panel-active'));
    groupEl.querySelector(`[data-tab-panel-id="${CSS.escape(catId)}"]`)?.classList.add('tab-panel-active');
  }

  // Wire tab clicks, keyboard activation, and pointer-based drag for reorder/ungroup
  groupEl.querySelectorAll<HTMLElement>('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      markInteractedTabGroup(group.id);
      switchToTab(tab.dataset.tabCategoryId!);
    });
    tab.addEventListener('focus', () => markInteractedTabGroup(group.id));
    tab.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        markInteractedTabGroup(group.id);
        switchToTab(tab.dataset.tabCategoryId!);
      }
    });
    initTabDrag(tab);
  });

  groupEl.addEventListener('bb:navigate-tab', ((e: CustomEvent<{ direction: TabDirection }>) => {
    const activeId = getActiveTabId(group);
    const nextId = getAdjacentTabId(group.categories, activeId, e.detail.direction);
    if (!nextId) return;
    e.preventDefault();
    switchToTab(nextId);
  }) as EventListener);

  // Wire bookmark cards in all panels
  wireBookmarkCards(groupEl);

  // Group header drag handle
  const handle = groupEl.querySelector('.category-drag-handle') as HTMLElement;
  initHandleDrag(handle, () => ({ kind: 'tabGroup', id: group.id }));
  makeHandleKeyboardMovable(handle, 'tabGroup', group.id, group.name);

  return groupEl;
}

export function renderCategories(): void {
  const container = document.getElementById('categories-container')!;
  // Rebuilding drops keyboard focus to <body>; put it back on the same control.
  const active = document.activeElement;
  const focusToRestore = active && container.contains(active) ? focusKey(active) : null;
  try {
    renderCategoriesInto(container);
  } finally {
    if (focusToRestore) restoreFocus(focusToRestore, container);
  }
}

function renderCategoriesInto(container: HTMLElement): void {
  container.classList.remove('startup-loading');
  container.innerHTML = '';
  if (letterFilter.letter) {
    container.dataset.bookmarkInitialFilter = letterFilter.letter;
    container.dataset.bookmarkFilterMode = letterFilter.mode;
  } else {
    delete container.dataset.bookmarkInitialFilter;
    delete container.dataset.bookmarkFilterMode;
  }

  const layoutItems = getLayoutItems();
  const categories = getCategories();

  if (categories.length === 0 && layoutItems.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>No categories yet</h3>
        <p>Click the "+" button at the top to add a category</p>
      </div>
    `;
    return;
  }

  const currentCardSize = getCardSize();
  const showCardNames = getShowCardNames();

  // If we have layout items (Convex mode), use them
  const items = layoutItems.length > 0 ? layoutItems : categories.map((c) => ({ type: 'category' as const, category: c }));

  const isMobile = mobileQuery().matches;

  if (letterFilter.letter && letterFilter.mode === 'flat') {
    container.appendChild(renderFlatLetterView(letterFilter.letter, currentCardSize, showCardNames));
  } else {
    items.forEach((item) => {
      if (item.type === 'category') {
        container.appendChild(renderSingleCategory(item.category, currentCardSize, showCardNames));
      } else if (isMobile) {
        container.appendChild(renderMobileTabGroup(item.group, currentCardSize, showCardNames));
      } else {
        container.appendChild(renderTabGroup(item.group, currentCardSize, showCardNames));
      }
    });
  }

  // Initialize drag controller once
  if (!dragListenersInitialized) {
    initDragListeners(renderCategories);
    dragListenersInitialized = true;
  }

  // After initial render, suppress fadeSlide animation on subsequent re-renders
  // (prevents visual disruption when Convex subscription updates the DOM)
  requestAnimationFrame(() => {
    container.classList.add('loaded');
  });
}

export function renderStartupShell(): void {
  const container = document.getElementById('categories-container');
  if (!container) return;
  container.classList.remove('loaded');
  container.classList.add('startup-loading');
  container.innerHTML = `
    <div class="startup-shell-group">
      <div class="startup-shell-bar"></div>
      <div class="startup-shell-grid">
        <div class="startup-shell-card"></div>
        <div class="startup-shell-card"></div>
        <div class="startup-shell-card"></div>
        <div class="startup-shell-card"></div>
      </div>
    </div>
    <div class="startup-shell-group">
      <div class="startup-shell-bar"></div>
      <div class="startup-shell-grid">
        <div class="startup-shell-card"></div>
        <div class="startup-shell-card"></div>
        <div class="startup-shell-card"></div>
      </div>
    </div>
  `;
}
