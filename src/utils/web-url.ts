/**
 * Bookmarks may only point at web pages. Anything else (javascript:, data:,
 * file:, chrome-extension:, ...) is refused on every local write path; the
 * Convex mutations enforce the same rule for synced data.
 */
export function isWebUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  return url.protocol === 'http:' || url.protocol === 'https:';
}

export const WEB_URL_ERROR = 'Only http:// and https:// links can be saved.';
