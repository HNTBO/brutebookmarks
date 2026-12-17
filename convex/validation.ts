/**
 * Server-side limits shared by every mutation (#48). Clients enforce the
 * same rules for a friendly message, but only these checks are trusted.
 */

export const MAX_URL_LENGTH = 2048;
export const MAX_TITLE_LENGTH = 500;
export const MAX_NAME_LENGTH = 200;
export const MAX_ICON_PATH_LENGTH = 50000;

/** Per-user caps, checked where a mutation already reads the siblings. */
export const MAX_CATEGORIES_PER_USER = 500;
export const MAX_TAB_GROUPS_PER_USER = 200;
// Matches the import limit (5000 bookmarks), so every state an import can
// create stays editable and a deleted category can be restored by undo.
export const MAX_BOOKMARKS_PER_CATEGORY = 5000;

export const THEMES = ['dark', 'light', 'auto'] as const;

export function validateName(name: string, what = 'Name'): void {
  if (name.length > MAX_NAME_LENGTH) throw new Error(`${what} too long`);
}

export function validateTitle(title: string): void {
  if (title.length > MAX_TITLE_LENGTH) throw new Error('Title too long');
}

/** Orders are midpoints between neighbours: any finite number is fine. */
export function validateOrder(order: number | undefined): void {
  if (order !== undefined && !Number.isFinite(order)) throw new Error('Invalid order');
}

/**
 * An #rgb, #rrggbb or #rrggbbaa colour (the theme code writes #rrggbb), or
 * undefined. Anything else is dropped rather than failing the whole save, so
 * one odd stored value can't stop preference sync.
 */
export function sanitizeAccent(value: string | undefined): string | undefined {
  return value !== undefined && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value) ? value : undefined;
}

/** A finite number clamped into [min, max]. */
export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) throw new Error('Invalid number');
  return Math.min(max, Math.max(min, value));
}
