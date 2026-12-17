const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Text-entry fields a dialog should start on, in preference to its buttons. */
const INITIAL_FIELD = [
  '[autofocus]',
  'input:not([type]):not([disabled])',
  'input[type="text"]:not([disabled])',
  'input[type="url"]:not([disabled])',
  'input[type="search"]:not([disabled])',
  'input[type="email"]:not([disabled])',
  'input[type="number"]:not([disabled])',
  'textarea:not([disabled])',
].join(', ');

export function isVisible(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest('.hidden, [hidden], [inert]')) return false;
  return el.getClientRects().length > 0;
}

/** Visible, tabbable elements inside a container, in DOM order. */
export function focusableIn(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isVisible);
}

/**
 * Move focus into a dialog that just opened: its first text field, or else
 * the dialog itself (made programmatically focusable), so screen readers
 * announce it and Tab starts inside it.
 */
export function focusInitial(dialog: HTMLElement): void {
  const field = Array.from(dialog.querySelectorAll<HTMLElement>(INITIAL_FIELD)).find(isVisible);
  if (field) {
    field.focus({ preventScroll: true });
    return;
  }
  const target = dialog.querySelector<HTMLElement>('.modal-content, .welcome-gate-content') ?? dialog;
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
}

/**
 * Keep Tab and Shift+Tab inside a dialog. Also pulls focus back in when it
 * has escaped to the page behind (which a listener on the dialog itself never
 * sees). Returns true when it handled the key.
 */
export function containTab(dialog: HTMLElement, e: KeyboardEvent): boolean {
  if (e.key !== 'Tab') return false;
  const focusable = focusableIn(dialog);
  const active = document.activeElement;

  if (focusable.length === 0) {
    e.preventDefault();
    focusInitial(dialog);
    return true;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];

  if (!active || !dialog.contains(active)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
    return true;
  }
  const index = focusable.indexOf(active as HTMLElement);
  // From the first element, or from the dialog container itself (index -1),
  // Shift+Tab wraps to the end; Tab from the last element wraps to the start.
  if (e.shiftKey && index <= 0) {
    e.preventDefault();
    last.focus();
    return true;
  }
  if (!e.shiftKey && index === focusable.length - 1) {
    e.preventDefault();
    first.focus();
    return true;
  }
  return false;
}
