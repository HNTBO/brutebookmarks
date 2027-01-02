import { ConvexClient } from 'convex/browser';

declare global {
  interface Window {
    __BB_MOCK_CONVEX_CLIENT__?: ConvexClient;
  }
}

let client: ConvexClient | null = null;

export function initConvexClient(): ConvexClient | null {
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.__BB_MOCK_CONVEX_CLIENT__) {
    client = window.__BB_MOCK_CONVEX_CLIENT__;
    return client;
  }

  const url = import.meta.env.VITE_CONVEX_URL;
  if (!url) {
    console.log('[Convex] No VITE_CONVEX_URL configured - skipping Convex init');
    return null;
  }

  client = new ConvexClient(url);
  console.log('[Convex] Client initialized, connecting to:', url);
  return client;
}

export function getConvexClient(): ConvexClient | null {
  return client;
}

const AUTH_RETRY_MIN_MS = 1000;
const AUTH_RETRY_MAX_MS = 60_000;

let authWiring: AbortController | null = null;

/**
 * Wire Clerk authentication into the Convex client.
 * Call after both Clerk and Convex are initialized.
 *
 * Convex gives up for good after one failed token refresh (for example when a
 * laptop wakes up offline), so keep retrying: with a growing delay, and at
 * once when the browser comes back online or the tab is shown again.
 */
export function setConvexAuth(
  getToken: (forceRefresh: boolean) => Promise<string | null>,
  onAuthChange: (isAuthenticated: boolean) => void,
): void {
  if (!client) return;
  const convex = client;
  stopConvexAuth();
  authWiring = new AbortController();
  const { signal } = authWiring;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryDelay = AUTH_RETRY_MIN_MS;
  let connectedSince: number | null = null;

  const authenticate = () => {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    if (signal.aborted) return;
    convex.setAuth(
      async ({ forceRefreshToken }) => (await getToken(forceRefreshToken)) ?? undefined,
      (isAuthenticated) => {
        if (signal.aborted) return;
        if (isAuthenticated) {
          connectedSince ??= Date.now();
        } else {
          // A cached token can connect for a moment while refreshes still fail:
          // only a connection that lasted starts the delay over.
          if (connectedSince && Date.now() - connectedSince > AUTH_RETRY_MAX_MS) retryDelay = AUTH_RETRY_MIN_MS;
          connectedSince = null;
          retryTimer = setTimeout(authenticate, retryDelay);
          retryDelay = Math.min(retryDelay * 2, AUTH_RETRY_MAX_MS);
        }
        onAuthChange(isAuthenticated);
      },
    );
  };
  const retryNow = () => {
    if (retryTimer && document.visibilityState === 'visible') authenticate();
  };
  window.addEventListener('online', retryNow, { signal });
  document.addEventListener('visibilitychange', retryNow, { signal });
  authenticate();

  console.log('[Convex] Auth wired to Clerk');
}

/** Stop retrying the sign-in once the account session has ended. */
export function stopConvexAuth(): void {
  authWiring?.abort();
  authWiring = null;
}
