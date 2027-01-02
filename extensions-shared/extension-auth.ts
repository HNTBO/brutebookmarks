import { getAppUrl, getStoredToken, isConnected, TOKEN_KEY } from './auth';
import {
  isChromiumClerkRefreshSupported,
  type ChromiumTokenFailureReason,
} from './chromium-clerk';

export type ExtensionAuthState = 'connected' | 'expired' | 'signed_out';

export interface ExtensionAuthSnapshot {
  state: ExtensionAuthState;
  token: string | null;
}

export type RefreshTokenResult =
  | { ok: true; token: string }
  | { ok: false; message: string };

const REFRESH_TIMEOUT_MS = 15_000;
const TOKEN_MIN_VALIDITY_MS = 30_000;
let lastRefreshFailure: ChromiumTokenFailureReason | null = null;
let backgroundRefreshPromise: Promise<string | null> | null = null;

export async function getAuthState(): Promise<ExtensionAuthSnapshot> {
  const token = await getStoredToken();

  if (!token) {
    return { state: 'signed_out', token: null };
  }

  if (!isConnected(token, TOKEN_MIN_VALIDITY_MS)) {
    return { state: 'expired', token };
  }

  return { state: 'connected', token };
}

export async function getValidConvexToken(): Promise<string | null> {
  const snapshot = await getAuthState();
  if (snapshot.state === 'connected') return snapshot.token;

  return await refreshConvexToken();
}

export async function refreshConvexToken(): Promise<string | null> {
  if (backgroundRefreshPromise) return await backgroundRefreshPromise;
  backgroundRefreshPromise = requestFreshTokenFromBackground().finally(() => {
    backgroundRefreshPromise = null;
  });
  return await backgroundRefreshPromise;
}

export function getLastRefreshFailure(): ChromiumTokenFailureReason | null {
  return lastRefreshFailure;
}

/** Open the app in a background tab, wait for it to hand over a token, and close it. */
export async function requestFreshTokenFromApp(): Promise<RefreshTokenResult> {
  const existing = await getValidConvexToken();
  if (existing) return { ok: true, token: existing };

  const url = await getAppUrl();
  const tab = await browser.tabs.create({ url, active: false });

  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      cleanup();
      resolve({
        ok: false,
        message: 'Reconnect timed out. Is the app open and signed in?',
      });
    }, REFRESH_TIMEOUT_MS);

    function cleanup() {
      browser.storage.onChanged.removeListener(onTokenChanged);
      clearTimeout(timeout);
      if (tab.id) browser.tabs.remove(tab.id).catch(() => {});
    }

    function finish(result: RefreshTokenResult) {
      cleanup();
      resolve(result);
    }

    function onTokenChanged(changes: Record<string, Browser.storage.StorageChange>, areaName: string) {
      if (areaName !== 'local') return;
      const rawToken = changes[TOKEN_KEY]?.newValue;
      if (typeof rawToken !== 'string' || !isConnected(rawToken)) return;

      lastRefreshFailure = null;
      finish({ ok: true, token: rawToken });
    }

    browser.storage.onChanged.addListener(onTokenChanged);
  });
}

async function requestFreshTokenFromBackground(): Promise<string | null> {
  if (!isChromiumClerkRefreshSupported()) {
    lastRefreshFailure = import.meta.env.BROWSER === 'chrome' ? 'misconfigured' : 'signed_out';
    return null;
  }

  try {
    const response = await browser.runtime.sendMessage({
      type: 'BB_GET_AUTH_TOKEN',
    }) as {
      success?: boolean;
      token?: string | null;
      reason?: ChromiumTokenFailureReason;
    };

    if (typeof response?.token !== 'string' || !isConnected(response.token, TOKEN_MIN_VALIDITY_MS)) {
      lastRefreshFailure = response?.reason ?? 'transient';
      return null;
    }

    lastRefreshFailure = null;
    return response.token;
  } catch {
    lastRefreshFailure = typeof navigator !== 'undefined' && navigator.onLine === false
      ? 'offline'
      : 'transient';
    return null;
  }
}
