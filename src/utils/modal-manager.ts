/**
 * Centralized modal close pipeline and focus management.
 *
 * Each modal registers a close function via `registerModal()`.
 * The manager provides:
 * - `dismissModal(id)` — close a specific modal through its proper function
 * - `dismissAllModals()` — close all active modals (used by global Escape)
 * - `isModalActive(id)` — check if a modal is open
 *
 * It also owns keyboard focus for every registered dialog, whichever code
 * opens or closes it (they only toggle the `active` class):
 * - on open, focus moves inside (first text field, otherwise the dialog);
 * - Tab and Shift+Tab stay inside the topmost open dialog, and focus that
 *   has escaped to the page behind is pulled back in;
 * - on close, focus returns to the element that opened the dialog, or to its
 *   replacement if the page was re-rendered meanwhile.
 */

import { containTab, focusInitial, isVisible } from './focus-trap';
import { focusKey, restoreFocus } from './focus-restore';

type CloseFn = () => void;

const registry = new Map<string, CloseFn | null>();
/** Open dialogs, most recently opened last. */
const openStack: string[] = [];
const openers = new Map<string, { element: HTMLElement | null; key: string | null }>();

let currentFocus: Element | null = null;
let previousFocus: Element | null = null;
let documentListenersInstalled = false;

function installDocumentListeners(): void {
  if (documentListenersInstalled) return;
  documentListenersInstalled = true;
  document.addEventListener('focusin', (event) => {
    previousFocus = currentFocus;
    currentFocus = event.target as Element;
  }, true);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const top = topOpenDialog();
    if (top) containTab(top, event);
  }, true);
}

function topOpenDialog(): HTMLElement | null {
  for (let i = openStack.length - 1; i >= 0; i--) {
    const el = document.getElementById(openStack[i]);
    if (el?.classList.contains('active')) return el;
  }
  return null;
}

function rememberOpener(modalId: string, dialog: HTMLElement): void {
  // The opener is whatever had focus outside this dialog. Some dialogs focus
  // their own button synchronously, so fall back to the focus before that.
  const active = document.activeElement;
  let opener: Element | null = active && active !== document.body && !dialog.contains(active) ? active : null;
  if (!opener && previousFocus && previousFocus !== document.body && !dialog.contains(previousFocus)) {
    opener = previousFocus;
  }
  const element = opener instanceof HTMLElement ? opener : null;
  openers.set(modalId, { element, key: focusKey(element) });
}

function onOpened(modalId: string, dialog: HTMLElement): void {
  rememberOpener(modalId, dialog);
  const index = openStack.indexOf(modalId);
  if (index !== -1) openStack.splice(index, 1);
  openStack.push(modalId);
  if (!dialog.contains(document.activeElement)) focusInitial(dialog);
}

function onClosed(modalId: string, dialog: HTMLElement): void {
  const index = openStack.indexOf(modalId);
  if (index !== -1) openStack.splice(index, 1);
  const opener = openers.get(modalId);
  openers.delete(modalId);

  // Leave focus alone if the close handler deliberately moved it elsewhere.
  const active = document.activeElement;
  if (active && active !== document.body && !dialog.contains(active)) return;

  if (opener?.element?.isConnected && isVisible(opener.element)) {
    opener.element.focus({ preventScroll: true });
    if (document.activeElement === opener.element) return;
  }
  if (restoreFocus(opener?.key ?? null)) return;

  const top = topOpenDialog();
  if (top) focusInitial(top);
}

function observe(modalId: string, dialog: HTMLElement): void {
  let wasOpen = dialog.classList.contains('active');
  if (wasOpen) onOpened(modalId, dialog);
  new MutationObserver(() => {
    const isOpen = dialog.classList.contains('active');
    if (isOpen === wasOpen) return;
    wasOpen = isOpen;
    if (isOpen) onOpened(modalId, dialog);
    else onClosed(modalId, dialog);
  }).observe(dialog, { attributes: true, attributeFilter: ['class'] });
}

/**
 * Register a modal's close function. Call once during init. Pass `null` for a
 * dialog that Escape must not close (the welcome gate).
 */
export function registerModal(modalId: string, closeFn: CloseFn | null): void {
  if (registry.has(modalId)) {
    registry.set(modalId, closeFn);
    return;
  }
  registry.set(modalId, closeFn);
  installDocumentListeners();
  const el = document.getElementById(modalId);
  if (el) observe(modalId, el);
}

/** Close a specific modal through its registered close function. */
export function dismissModal(modalId: string): void {
  const closeFn = registry.get(modalId);
  if (closeFn) {
    closeFn();
  } else {
    // Fallback for unregistered modals — direct class removal
    document.getElementById(modalId)?.classList.remove('active');
  }
}

/** Check if a modal is currently active. */
export function isModalActive(modalId: string): boolean {
  return document.getElementById(modalId)?.classList.contains('active') ?? false;
}

/** Close only the topmost (last-registered) active modal. Used by global Escape. */
export function dismissTopModal(): void {
  const entries = Array.from(registry.entries());
  for (let i = entries.length - 1; i >= 0; i--) {
    const [modalId, closeFn] = entries[i];
    if (closeFn && isModalActive(modalId)) {
      closeFn();
      return;
    }
  }
}

/** Close all currently active modals via their registered close functions. */
export function dismissAllModals(): void {
  for (const [modalId, closeFn] of registry) {
    if (closeFn && isModalActive(modalId)) {
      closeFn();
    }
  }
}
