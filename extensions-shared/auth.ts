/**
 * Auth module for the browser extension.
 *
 * Chromium obtains fresh Convex tokens from Clerk in the background. Storage is
 * only a short-lived cache; the BruteBookmarks website bridge remains a fallback
 * for unsupported browsers and explicit recovery flows.
 */

export const TOKEN_KEY = 'bb_auth_token';
const APP_URL_KEY = 'bb_app_url';

export async function getStoredToken(): Promise<string | null> {
  const result = await browser.storage.local.get(TOKEN_KEY);
  const token = result[TOKEN_KEY];
  return typeof token === 'string' ? token : null;
}

export async function storeToken(token: string): Promise<void> {
  await browser.storage.local.set({ [TOKEN_KEY]: token });
  // Signed in (relayed by the website or refreshed by Chromium): the old
  // local-mode snapshot is stale and must not drive a Quick Save fallback (#50).
  await browser.storage.local.remove('bb_local_quick_save_snapshot');
}

export async function clearToken(): Promise<void> {
  await browser.storage.local.remove(TOKEN_KEY);
}

export async function getAppUrl(): Promise<string> {
  const result = await browser.storage.local.get(APP_URL_KEY);
  const appUrl = result[APP_URL_KEY];
  return typeof appUrl === 'string' ? appUrl : 'https://brutebookmarks.com';
}

export function getTokenExpiry(token: string | null): number | null {
  if (!token || token.length === 0) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded));
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Issuer the app's Convex tokens come from (the Clerk frontend API). */
function expectedIssuer(): string | null {
  try {
    const frontendApi = import.meta.env.VITE_CLERK_FRONTEND_API as string | undefined;
    return frontendApi ? new URL(frontendApi).origin : null;
  } catch {
    return null;
  }
}

/**
 * True for a JWT that is unexpired and, when the build knows its Clerk
 * issuer, was issued by it. Used to vet tokens relayed by the website.
 */
export function isAcceptableAppToken(token: unknown): token is string {
  if (typeof token !== 'string' || token.length > 16384) return false;
  // Three non-empty base64url segments: header, payload, signature.
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token) || !isConnected(token)) return false;
  const issuer = expectedIssuer();
  if (!issuer) return true;
  try {
    const base64 = token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
    return typeof payload.iss === 'string' && new URL(payload.iss).origin === issuer;
  } catch {
    return false;
  }
}

export function isConnected(token: string | null, minValidityMs = 0): boolean {
  if (!token || token.length === 0) return false;
  const expiresAt = getTokenExpiry(token);
  return expiresAt !== null && expiresAt > Date.now() + minValidityMs;
}
