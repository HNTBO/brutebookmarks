/**
 * Bookmarks may only point at web pages. Anything else (javascript:, data:,
 * file:, chrome-extension:, mailto:, ...) is refused or skipped on every
 * write path; the Convex mutations enforce the same rules for synced data.
 */

/** Limits shared with convex/bookmarks.ts and convex/categories.ts. */
export const MAX_URL_LENGTH = 2048;
export const MAX_TITLE_LENGTH = 500;
export const MAX_NAME_LENGTH = 200;

export function isWebUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  return url.protocol === 'http:' || url.protocol === 'https:';
}

/**
 * The trimmed URL when it is an http(s) link within the server's length
 * limit, otherwise null. An allow-list: leading spaces, embedded tabs and
 * unusual schemes (java\tscript:, data:, ftp:, chrome-extension:) all fail.
 */
export function normalizeWebUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH || !isWebUrl(trimmed)) return null;
  return trimmed;
}

/** Trim text and cut it to `max` characters. */
export function clampText(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

/** What an import left out or shortened, for the summary shown to the user. */
export interface ImportAdjustments {
  /** Links skipped because they aren't http(s) or are too long. */
  skipped: number;
  /** Titles or folder names cut to the server's limits. */
  truncated: number;
}

export const WEB_URL_ERROR = 'Only http:// and https:// links can be saved.';
