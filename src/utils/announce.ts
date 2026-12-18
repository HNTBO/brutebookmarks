/**
 * Polite screen-reader announcements for actions that have no visible
 * confirmation of their own (undo, redo, background saves).
 */
let region: HTMLElement | null = null;

export function announce(message: string): void {
  if (!region) {
    region = document.createElement('div');
    region.id = 'sr-announcer';
    region.className = 'visually-hidden';
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    document.body.appendChild(region);
  }
  // Clear first so repeating the same message is announced again.
  region.textContent = '';
  const target = region;
  setTimeout(() => { target.textContent = message; }, 50);
}

/** A readable reason from an unknown error. */
export function errorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (error instanceof Error && error.message) {
    // Convex prefixes server errors with request details; keep the reason.
    const match = /Uncaught Error: ([^\n]+)/.exec(error.message);
    return (match ? match[1] : error.message).replace(/\s*at .*$/s, '').trim();
  }
  return fallback;
}
