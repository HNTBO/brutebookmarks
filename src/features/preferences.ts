import type { UserPreferences } from '../types';
import { savePreferencesToConvex } from '../data/store';
import { getTheme, getResolvedTheme, getAccentColorDark, getAccentColorLight } from './theme';
import { pushUndo } from './undo';

let currentCardSize = 90;
let currentPageWidth = 100;
let showCardNames = true;
let autofillUrl = false;
let openBookmarksInNewTab = true;
let useBruteProfilePicture = false;
let easterEggs = true;
let showNameOnHover = true;
let mobileColumns: 3 | 4 | 5 = 5;

// Cached media query for mobile breakpoint (lazy-init for Node test compat)
let mobileQuery: MediaQueryList | null = null;
export function getMobileQuery(): MediaQueryList {
  if (!mobileQuery) mobileQuery = window.matchMedia('(max-width: 768px)');
  return mobileQuery;
}

// Barscale & wireframe — localStorage only, no Convex sync
type BarscaleSize = 'S' | 'M' | 'L';
const BARSCALE_PX: Record<BarscaleSize, number> = { S: 31, M: 37, L: 44 };
const BARSCALE_CYCLE: BarscaleSize[] = ['S', 'M', 'L'];
let currentBarscale: BarscaleSize = 'L';
let wireframeDark = false;
let wireframeLight = false;

// Lazy init — reads all preference state from localStorage on first access
let _prefsInitialized = false;
function ensurePrefsInit(): void {
  if (_prefsInitialized) return;
  _prefsInitialized = true;

  currentCardSize = Math.max(60, Math.min(120, parseInt(localStorage.getItem('cardSize') || '90') || 90));
  currentPageWidth = Math.max(50, Math.min(100, parseInt(localStorage.getItem('pageWidth') || '100') || 100));
  showCardNames = localStorage.getItem('showCardNames') !== 'false';
  autofillUrl = localStorage.getItem('autofillUrl') === 'true';
  openBookmarksInNewTab = localStorage.getItem('openBookmarksInNewTab') !== 'false';
  useBruteProfilePicture = localStorage.getItem('useBruteProfilePicture') === 'true';
  easterEggs = localStorage.getItem('easterEggs') !== 'false';
  showNameOnHover = localStorage.getItem('showNameOnHover') !== 'false';
  mobileColumns = (parseInt(localStorage.getItem('mobileColumns') || '5') || 5) as 3 | 4 | 5;
  currentBarscale = (localStorage.getItem('barscale') as BarscaleSize) || 'L';

  // Wireframe per theme — migrate legacy single key on first load
  wireframeDark = localStorage.getItem('wireframe_dark') === 'true'
    || (localStorage.getItem('wireframe_dark') === null && localStorage.getItem('wireframe') === 'true');
  wireframeLight = localStorage.getItem('wireframe_light') === 'true';
  if (localStorage.getItem('wireframe') !== null) {
    localStorage.setItem('wireframe_dark', String(wireframeDark));
    localStorage.setItem('wireframe_light', String(wireframeLight));
    localStorage.removeItem('wireframe');
  }
}

function getCurrentWireframe(): boolean {
  ensurePrefsInit();
  const theme = getResolvedTheme();
  return theme === 'dark' ? wireframeDark : wireframeLight;
}

export function getCardSize(): number {
  ensurePrefsInit();
  return currentCardSize;
}

export function getPageWidth(): number {
  ensurePrefsInit();
  return currentPageWidth;
}

export function getShowCardNames(): boolean {
  ensurePrefsInit();
  return showCardNames;
}

export function getAutofillUrl(): boolean {
  ensurePrefsInit();
  return autofillUrl;
}

export function getOpenBookmarksInNewTab(): boolean {
  ensurePrefsInit();
  return openBookmarksInNewTab;
}

export function getUseBruteProfilePicture(): boolean {
  ensurePrefsInit();
  return useBruteProfilePicture;
}

export function getEasterEggs(): boolean {
  ensurePrefsInit();
  return easterEggs;
}

export function getShowNameOnHover(): boolean {
  ensurePrefsInit();
  return showNameOnHover;
}

export function getMobileColumns(): number {
  ensurePrefsInit();
  return mobileColumns;
}

export function setMobileColumns(cols: 3 | 4 | 5): void {
  mobileColumns = cols;
  localStorage.setItem('mobileColumns', String(cols));
  applyCardSizeToDOM();
}

export function toggleShowNameOnHover(enabled: boolean): void {
  showNameOnHover = enabled;
  localStorage.setItem('showNameOnHover', String(showNameOnHover));
}

export function toggleEasterEggs(enabled: boolean): void {
  easterEggs = enabled;
  localStorage.setItem('easterEggs', String(easterEggs));
}

/** Collect all current preferences into one object (used by savePreferencesToConvex). */
export function collectPreferences(): UserPreferences {
  ensurePrefsInit();
  return {
    theme: getTheme(),
    accentColorDark: getAccentColorDark(),
    accentColorLight: getAccentColorLight(),
    wireframeDark,
    wireframeLight,
    cardSize: currentCardSize,
    pageWidth: currentPageWidth,
    showCardNames,
    autofillUrl,
    openBookmarksInNewTab,
    useBruteProfilePicture,
  };
}

export function updateCardSize(size: number): void {
  currentCardSize = size;
  applyCardSizeToDOM();
  localStorage.setItem('cardSize', String(currentCardSize));
  savePreferencesToConvex();
}

/**
 * Show a size while the size controller is dragged, without saving it.
 * The drag saves the final values once with updateCardSize/updatePageWidth (#59).
 */
export function previewCardSize(size: number): void {
  ensurePrefsInit();
  if (size === currentCardSize) return;
  currentCardSize = size;
  applyCardSizeToDOM();
}

export function previewPageWidth(width: number): void {
  ensurePrefsInit();
  if (width === currentPageWidth) return;
  currentPageWidth = width;
  applyPageWidthToDOM();
}

export function updatePageWidth(width: number): void {
  currentPageWidth = width;
  applyPageWidthToDOM();
  localStorage.setItem('pageWidth', String(currentPageWidth));
  savePreferencesToConvex();
}

export function toggleCardNames(show: boolean, renderCallback: () => void): void {
  const old = showCardNames;
  showCardNames = show;
  localStorage.setItem('showCardNames', String(showCardNames));
  renderCallback();
  savePreferencesToConvex();
  pushUndo({
    undo: () => toggleCardNames(old, renderCallback),
    redo: () => toggleCardNames(show, renderCallback),
  });
}

export function toggleAutofillUrl(enabled: boolean): void {
  autofillUrl = enabled;
  localStorage.setItem('autofillUrl', String(autofillUrl));
  savePreferencesToConvex();
}

export function toggleOpenBookmarksInNewTab(enabled: boolean): void {
  openBookmarksInNewTab = enabled;
  localStorage.setItem('openBookmarksInNewTab', String(openBookmarksInNewTab));
  savePreferencesToConvex();
}

export function toggleUseBruteProfilePicture(enabled: boolean): void {
  useBruteProfilePicture = enabled;
  localStorage.setItem('useBruteProfilePicture', String(useBruteProfilePicture));
  applyBruteProfilePictureToDOM();
  savePreferencesToConvex();
}

/** Apply preferences from Convex subscription — updates state + DOM + localStorage, no save back. */
export function applyPreferences(prefs: UserPreferences, renderCallback: () => void): void {
  ensurePrefsInit();
  const cardChanged = currentCardSize !== prefs.cardSize;
  const widthChanged = currentPageWidth !== prefs.pageWidth;
  const namesChanged = showCardNames !== prefs.showCardNames;
  const wireframeChanged = wireframeDark !== prefs.wireframeDark || wireframeLight !== prefs.wireframeLight;

  currentCardSize = prefs.cardSize;
  currentPageWidth = prefs.pageWidth;
  showCardNames = prefs.showCardNames;
  autofillUrl = prefs.autofillUrl;
  openBookmarksInNewTab = prefs.openBookmarksInNewTab;
  useBruteProfilePicture = prefs.useBruteProfilePicture;
  wireframeDark = prefs.wireframeDark;
  wireframeLight = prefs.wireframeLight;

  localStorage.setItem('cardSize', String(currentCardSize));
  localStorage.setItem('pageWidth', String(currentPageWidth));
  localStorage.setItem('showCardNames', String(showCardNames));
  localStorage.setItem('autofillUrl', String(autofillUrl));
  localStorage.setItem('openBookmarksInNewTab', String(openBookmarksInNewTab));
  localStorage.setItem('useBruteProfilePicture', String(useBruteProfilePicture));
  localStorage.setItem('wireframe_dark', String(wireframeDark));
  localStorage.setItem('wireframe_light', String(wireframeLight));

  if (cardChanged) applyCardSizeToDOM();
  if (widthChanged) applyPageWidthToDOM();
  if (wireframeChanged) applyWireframeToDOM();
  if (namesChanged) renderCallback();
  applyBruteProfilePictureToDOM();

  syncPreferencesUI();
}

export function getCardGap(size: number): number {
  const t = (size - 60) / 60;
  return Math.round(8 + t * 16);
}

/** Button size scales with card size (same pattern as .bookmark-icon). */
export function getBtnSize(cardSize: number): number {
  return Math.round(Math.min(28, Math.max(18, cardSize * 0.25)));
}

function applyCardSizeToDOM(): void {
  const mobile = getMobileQuery().matches;
  const btnSize = getBtnSize(currentCardSize);

  document.querySelectorAll<HTMLElement>('.bookmarks-grid').forEach((grid) => {
    if (mobile) {
      grid.style.gridTemplateColumns = `repeat(${mobileColumns}, 1fr)`;
      grid.style.gap = `${getCardGap(60)}px`;
    } else {
      const gap = getCardGap(currentCardSize);
      grid.style.gridTemplateColumns = `repeat(auto-fill, minmax(${currentCardSize}px, 1fr))`;
      grid.style.gap = `${gap}px`;
    }
    grid.style.setProperty('--btn-size', `${btnSize}px`);
  });
}

function applyPageWidthToDOM(): void {
  document.documentElement.style.setProperty('--page-width', `${800 + (currentPageWidth / 100) * 800}px`);
}

export function syncPreferencesUI(): void {
  ensurePrefsInit();
  const checkbox = document.getElementById('show-card-names') as HTMLInputElement | null;
  if (checkbox) checkbox.checked = showCardNames;
  const autofillCheckbox = document.getElementById('autofill-url') as HTMLInputElement | null;
  if (autofillCheckbox) autofillCheckbox.checked = autofillUrl;
  const openInNewTabCheckbox = document.getElementById('open-bookmarks-in-new-tab') as HTMLInputElement | null;
  if (openInNewTabCheckbox) openInNewTabCheckbox.checked = openBookmarksInNewTab;
  const bruteProfileCheckbox = document.getElementById('use-brute-picture-profile') as HTMLInputElement | null;
  if (bruteProfileCheckbox) bruteProfileCheckbox.checked = useBruteProfilePicture;
  const easterEggsCheckbox = document.getElementById('easter-eggs') as HTMLInputElement | null;
  if (easterEggsCheckbox) easterEggsCheckbox.checked = easterEggs;
  const hoverCheckbox = document.getElementById('show-name-on-hover') as HTMLInputElement | null;
  if (hoverCheckbox) hoverCheckbox.checked = showNameOnHover;
  applyBruteProfilePictureToDOM();
}

function applyBruteProfilePictureToDOM(): void {
  for (const id of ['clerk-user-button', 'mobile-avatar-btn']) {
    document.getElementById(id)?.classList.toggle('force-brute-avatar', useBruteProfilePicture);
  }
}

// --- Barscale ---

function applyBarscaleToDOM(): void {
  if (getMobileQuery().matches) {
    // Let CSS handle the forced XS barscale on mobile
    document.documentElement.style.removeProperty('--bar-height');
    return;
  }
  document.documentElement.style.setProperty('--bar-height', `${BARSCALE_PX[currentBarscale]}px`);
}

function setBarscaleDirectly(size: BarscaleSize): void {
  currentBarscale = size;
  localStorage.setItem('barscale', currentBarscale);
  applyBarscaleToDOM();
}

export function cycleBarscale(): void {
  ensurePrefsInit();
  const old = currentBarscale;
  const idx = BARSCALE_CYCLE.indexOf(currentBarscale);
  currentBarscale = BARSCALE_CYCLE[(idx + 1) % BARSCALE_CYCLE.length];
  localStorage.setItem('barscale', currentBarscale);
  applyBarscaleToDOM();
  const newVal = currentBarscale;
  pushUndo({
    undo: () => setBarscaleDirectly(old),
    redo: () => setBarscaleDirectly(newVal),
  });
}

export function randomizeBarscale(): void {
  ensurePrefsInit();
  const old = currentBarscale;
  const others = BARSCALE_CYCLE.filter((s) => s !== currentBarscale);
  currentBarscale = others[Math.floor(Math.random() * others.length)];
  localStorage.setItem('barscale', currentBarscale);
  applyBarscaleToDOM();
  const newVal = currentBarscale;
  pushUndo({
    undo: () => setBarscaleDirectly(old),
    redo: () => setBarscaleDirectly(newVal),
  });
}

// --- Wireframe ---

export function applyWireframeToDOM(): void {
  if (getCurrentWireframe()) {
    document.documentElement.setAttribute('data-wireframe', '');
  } else {
    document.documentElement.removeAttribute('data-wireframe');
  }
}

function saveWireframeState(): void {
  localStorage.setItem('wireframe_dark', String(wireframeDark));
  localStorage.setItem('wireframe_light', String(wireframeLight));
  savePreferencesToConvex();
}

function setWireframeState(theme: string, val: boolean): void {
  if (theme === 'dark') wireframeDark = val;
  else wireframeLight = val;
  saveWireframeState();
  applyWireframeToDOM();
}

export function toggleWireframe(): void {
  ensurePrefsInit();
  const theme = getResolvedTheme();
  const oldVal = theme === 'dark' ? wireframeDark : wireframeLight;
  if (theme === 'dark') {
    wireframeDark = !wireframeDark;
  } else {
    wireframeLight = !wireframeLight;
  }
  saveWireframeState();
  applyWireframeToDOM();
  const newVal = !oldVal;
  pushUndo({
    undo: () => setWireframeState(theme, oldVal),
    redo: () => setWireframeState(theme, newVal),
  });
}

export function randomizeWireframe(): void {
  ensurePrefsInit();
  const theme = getResolvedTheme();
  const oldVal = theme === 'dark' ? wireframeDark : wireframeLight;
  const val = Math.random() > 0.5;
  if (theme === 'dark') {
    wireframeDark = val;
  } else {
    wireframeLight = val;
  }
  saveWireframeState();
  applyWireframeToDOM();
  pushUndo({
    undo: () => setWireframeState(theme, oldVal),
    redo: () => setWireframeState(theme, val),
  });
}

export function initBarscaleAndWireframe(): void {
  ensurePrefsInit();
  applyBarscaleToDOM();
  applyWireframeToDOM();
}
