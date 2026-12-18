import { getCategories, createBookmark, updateBookmark, replaceBookmarkIcon, deleteBookmarkById, isConvexMode, MISSING_CATEGORY_ERROR, MISSING_BOOKMARK_ERROR } from '../../data/store';
import { runSave } from '../../utils/save-feedback';
import { errorMessage } from '../../utils/announce';
import { isWebUrl, WEB_URL_ERROR } from '../../utils/web-url';
import { wireModalSwipeDismiss } from '../../utils/modal-swipe-dismiss';
import { registerModal } from '../../utils/modal-manager';
import { cachedFavicons, discoveredIcon, loadFavicon } from '../../data/favicon-lookup';
import { getConvexClient } from '../../data/convex-client';
import { api } from '../../../convex/_generated/api';
import { getIconUrl } from '../../utils/icons';
import { cancelPendingIconChoice, initLucideOption, resetIconPicker, setSelectedIconPath, getSelectedImportedFavicon, handleUrlChange, detectIconType, iconTypeLabel, setActiveIconButton } from '../icon-picker';
import { styledAlert, styledConfirm } from './confirm-modal';
import { getAutofillUrl } from '../../features/preferences';
import { escapeHtml } from '../../utils/escape-html';

let editingBookmarkId: string | null = null;
let titleFetchGeneration = 0;

function populateCategorySelect(selectedCategoryId: string): void {
  const select = document.getElementById('bookmark-category-select') as HTMLSelectElement;
  const categories = getCategories();
  select.innerHTML = categories
    .map((cat) => `<option value="${escapeHtml(cat.id)}" ${cat.id === selectedCategoryId ? 'selected' : ''}>${escapeHtml(cat.name)}</option>`)
    .join('');
}

async function fetchAndSetTitle(url: string): Promise<void> {
  const titleInput = document.getElementById('bookmark-title') as HTMLInputElement;
  // Never overwrite user-entered title
  if (titleInput.value.trim()) return;

  const generation = ++titleFetchGeneration;
  titleInput.placeholder = 'Fetching title...';

  let title: string | null = null;

  if (isConvexMode()) {
    const client = getConvexClient();
    if (client) {
      try {
        const result = await client.action(api.metadata.fetchPageTitle, { url });
        title = result.title;
      } catch {
        // Silently fail
      }
    }
  }

  // Fallback: capitalize domain name
  if (!title) {
    try {
      const hostname = new URL(url).hostname.replace(/^www\./, '');
      const name = hostname.split('.')[0];
      title = name.charAt(0).toUpperCase() + name.slice(1);
    } catch {
      // Invalid URL — do nothing
    }
  }

  // Discard if user typed a title in the meantime, or a newer fetch started
  if (generation !== titleFetchGeneration || titleInput.value.trim()) {
    titleInput.placeholder = 'Title';
    return;
  }

  if (title) {
    titleInput.value = title;
  }
  titleInput.placeholder = 'Title';
}

export async function openAddBookmarkModal(categoryId: string): Promise<void> {
  editingBookmarkId = null;
  document.getElementById('bookmark-modal-title')!.textContent = 'Add Bookmark';
  document.getElementById('delete-bookmark-btn')!.classList.add('hidden');
  (document.getElementById('bookmark-title') as HTMLInputElement).value = '';
  (document.getElementById('bookmark-url') as HTMLInputElement).value = '';
  (document.getElementById('bookmark-category-id') as HTMLInputElement).value = categoryId;
  (document.getElementById('bookmark-icon-path') as HTMLInputElement).value = '';
  (document.getElementById('preview-icon') as HTMLImageElement).src = '';
  document.getElementById('icon-source')!.textContent = 'No icon selected';
  document.getElementById('icon-search-container')!.classList.add('hidden');
  document.getElementById('emoji-search-container')!.classList.add('hidden');
  document.getElementById('icon-results')!.innerHTML = '';
  resetIconPicker();
  setActiveIconButton(null);
  populateCategorySelect(categoryId);
  document.getElementById('bookmark-modal')!.classList.add('active');

  if (getAutofillUrl()) {
    try {
      const text = await navigator.clipboard.readText();
      if (text && /^https?:\/\/.+/i.test(text.trim())) {
        const urlInput = document.getElementById('bookmark-url') as HTMLInputElement;
        urlInput.value = text.trim();
        urlInput.dispatchEvent(new Event('change'));
      }
    } catch {
      // Clipboard access denied or unavailable — silently ignore
    }
  }
}

export function openEditBookmarkModal(categoryId: string, bookmarkId: string): void {
  editingBookmarkId = bookmarkId;
  const category = getCategories().find((c) => c.id === categoryId);
  if (!category) return;

  const bookmark = category.bookmarks.find((b) => b.id === bookmarkId);
  if (!bookmark) return;

  document.getElementById('bookmark-modal-title')!.textContent = 'Edit Bookmark';
  document.getElementById('delete-bookmark-btn')!.classList.remove('hidden');
  (document.getElementById('bookmark-title') as HTMLInputElement).value = bookmark.title;
  (document.getElementById('bookmark-url') as HTMLInputElement).value = bookmark.url;
  (document.getElementById('bookmark-category-id') as HTMLInputElement).value = categoryId;
  (document.getElementById('bookmark-icon-path') as HTMLInputElement).value = bookmark.iconPath || '';

  if (bookmark.iconPath) {
    const type = detectIconType(bookmark.iconPath, bookmark.importedFavicon);
    (document.getElementById('preview-icon') as HTMLImageElement).src = bookmark.iconPath;
    document.getElementById('icon-source')!.textContent = iconTypeLabel(type, bookmark.iconPath);
    setSelectedIconPath(bookmark.iconPath, bookmark.importedFavicon);
    setActiveIconButton(type);
  } else {
    (document.getElementById('preview-icon') as HTMLImageElement).src = getIconUrl(bookmark);
    document.getElementById('icon-source')!.textContent = 'Suggested favicon';
    setSelectedIconPath(null);
    setActiveIconButton(null);
  }

  document.getElementById('icon-search-container')!.classList.add('hidden');
  document.getElementById('emoji-search-container')!.classList.add('hidden');
  document.getElementById('icon-results')!.innerHTML = '';
  populateCategorySelect(categoryId);
  document.getElementById('bookmark-modal')!.classList.add('active');
}

export function closeBookmarkModal(): void {
  document.getElementById('bookmark-modal')!.classList.remove('active');
  resetIconPicker();
}

async function saveBookmark(event: Event): Promise<void> {
  event.preventDefault();
  cancelPendingIconChoice();
  const title = (document.getElementById('bookmark-title') as HTMLInputElement).value;
  const url = (document.getElementById('bookmark-url') as HTMLInputElement).value;
  const originalCategoryId = (document.getElementById('bookmark-category-id') as HTMLInputElement).value;
  const selectedCategoryId = (document.getElementById('bookmark-category-select') as HTMLSelectElement).value;
  const iconPath = (document.getElementById('bookmark-icon-path') as HTMLInputElement).value || null;

  // Older local bookmarks can hold other schemes; they stay editable as long
  // as their link isn't changed to another non-web one.
  const originalUrl = editingBookmarkId
    ? getCategories().flatMap((category) => category.bookmarks).find((bookmark) => bookmark.id === editingBookmarkId)?.url
    : undefined;
  if (!isWebUrl(url) && url !== originalUrl) {
    await styledAlert(WEB_URL_ERROR, 'Unsupported link');
    return;
  }

  const saveButton = document.querySelector<HTMLButtonElement>('#bookmark-form button[type="submit"]');
  let newId: string | null = null;
  // Another tab may have deleted the bookmark or the chosen category while
  // the form was open (#54): that gets its own explanation below.
  let missing: string | null = null;
  const saved = await runSave(saveButton, 'save the bookmark', async () => {
    try {
      if (editingBookmarkId) {
        const movedCategory = selectedCategoryId !== originalCategoryId ? selectedCategoryId : undefined;
        await updateBookmark(editingBookmarkId, title, url, iconPath, movedCategory, getSelectedImportedFavicon() ?? false);
      } else {
        newId = await createBookmark(selectedCategoryId, title, url, iconPath);
      }
    } catch (err) {
      if (err instanceof Error && (err.message === MISSING_BOOKMARK_ERROR || err.message === MISSING_CATEGORY_ERROR)) {
        missing = err.message;
        return;
      }
      throw err;
    }
  });
  if (missing === MISSING_BOOKMARK_ERROR) {
    // Keep the form and its text so nothing typed is lost.
    await styledAlert(MISSING_BOOKMARK_ERROR, 'Bookmark deleted');
    return;
  }
  if (missing === MISSING_CATEGORY_ERROR) {
    // Keep the form and its text, and offer the categories that exist now.
    populateCategorySelect(originalCategoryId);
    await styledAlert(MISSING_CATEGORY_ERROR, 'Category deleted');
    return;
  }
  if (!saved) return; // Keep the form open with what was typed.

  const createdId: string | null = newId;
  if (createdId !== null) {
    // Auto-fetch favicon if user didn't manually pick an icon
    if (!iconPath && url && /^https?:\/\//i.test(url)) {
      const synced = isConvexMode();
      const domain = new URL(url).hostname;
      const candidate = synced
        ? getConvexClient()!.action(api.favicons.resolveFavicon, { url }).then(discoveredIcon)
        : cachedFavicons([domain]).then(icons => icons.get(domain) ?? null);
      void candidate.then(async icon => {
        if (!icon) return;
        const result = await loadFavicon(icon);
        if (result.status === 'found' && isConvexMode() === synced) {
          await replaceBookmarkIcon({ id: createdId, url, iconPath: null }, result.url);
        }
      }).catch(() => {});
    }
  }
  closeBookmarkModal();
}

export async function deleteBookmark(categoryId: string, bookmarkId: string): Promise<void> {
  if (await styledConfirm('Delete this bookmark?', 'Delete Bookmark')) {
    try {
      await deleteBookmarkById(bookmarkId);
    } catch (err) {
      console.error('[Bookmark] Delete failed:', err);
      await styledAlert(`Couldn't delete the bookmark: ${errorMessage(err)}`, 'Not deleted');
    }
  }
}

async function deleteBookmarkFromModal(): Promise<void> {
  if (!editingBookmarkId) return;
  if (await styledConfirm('Delete this bookmark?', 'Delete Bookmark')) {
    await deleteBookmarkById(editingBookmarkId);
    closeBookmarkModal();
  }
}

export function initBookmarkModal(): void {
  initLucideOption();
  registerModal('bookmark-modal', closeBookmarkModal);

  // Close button
  document.getElementById('bookmark-modal-close')!.addEventListener('click', closeBookmarkModal);
  document.getElementById('bookmark-cancel-btn')!.addEventListener('click', closeBookmarkModal);
  document.getElementById('delete-bookmark-btn')!.addEventListener('click', deleteBookmarkFromModal);

  // Form submit
  document.getElementById('bookmark-form')!.addEventListener('submit', saveBookmark);

  // URL change — favicon + title fetch
  const urlInput = document.getElementById('bookmark-url')!;
  urlInput.addEventListener('input', cancelPendingIconChoice);
  urlInput.addEventListener('change', handleUrlChange);
  urlInput.addEventListener('change', () => {
    const url = (urlInput as HTMLInputElement).value.trim();
    if (url && /^https?:\/\//i.test(url)) {
      fetchAndSetTitle(url);
    }
  });

  // Backdrop click (pointer events for mouse/touch/pen parity)
  const modal = document.getElementById('bookmark-modal')!;
  let pointerDownOnBackdrop = false;
  modal.addEventListener('pointerdown', (e) => {
    pointerDownOnBackdrop = e.target === modal;
  });
  modal.addEventListener('pointerup', (e) => {
    if (pointerDownOnBackdrop && e.target === modal) {
      closeBookmarkModal();
    }
    pointerDownOnBackdrop = false;
  });

  // Mobile swipe-down to dismiss
  wireModalSwipeDismiss('bookmark-modal', closeBookmarkModal);
}
