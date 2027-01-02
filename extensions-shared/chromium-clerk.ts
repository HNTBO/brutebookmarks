const CLERK_PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
const CLERK_SYNC_HOST = import.meta.env.VITE_CLERK_SYNC_HOST as string | undefined;
const APP_ORIGIN = import.meta.env.VITE_APP_URL as string | undefined;
const IS_CHROMIUM_BUILD = import.meta.env.BROWSER === 'chrome';
const DEFAULT_APP_ORIGIN = 'https://brutebookmarks.com';

function normalizeOrigin(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.replace(/\/+$/, '');
}

function getClerkSyncHost(): string {
  const fromEnv = normalizeOrigin(CLERK_SYNC_HOST);
  if (fromEnv) return fromEnv;
  return normalizeOrigin(APP_ORIGIN) ?? DEFAULT_APP_ORIGIN;
}

export function isChromiumClerkRefreshSupported(): boolean {
  return IS_CHROMIUM_BUILD && !!CLERK_PUBLISHABLE_KEY;
}

export type ChromiumTokenFailureReason = 'signed_out' | 'offline' | 'transient' | 'misconfigured';

export type ChromiumTokenResult =
  | { ok: true; token: string }
  | { ok: false; reason: ChromiumTokenFailureReason; message: string };

export async function getFreshChromiumConvexToken(): Promise<ChromiumTokenResult> {
  // Check the constant here too: the bundler does not look inside the helper,
  // and would ship Clerk (2.5 MB) in the Firefox build.
  if (!IS_CHROMIUM_BUILD || !CLERK_PUBLISHABLE_KEY) {
    return {
      ok: false,
      reason: 'misconfigured',
      message: 'Chromium Clerk refresh is not configured in this build.',
    };
  }

  try {
    const { createClerkClient } = await import('@clerk/chrome-extension/client');
    const clerk = await createClerkClient({
      publishableKey: CLERK_PUBLISHABLE_KEY,
      background: true,
      syncHost: getClerkSyncHost(),
    });

    if (!clerk.session) {
      return { ok: false, reason: 'signed_out', message: 'No signed-in Clerk session is available.' };
    }

    const token = await clerk.session.getToken({ template: 'convex' });
    if (!token) {
      return { ok: false, reason: 'transient', message: 'Clerk did not return a Convex token.' };
    }
    return { ok: true, token };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return {
      ok: false,
      reason: offline || /network|fetch|offline/i.test(message) ? 'offline' : 'transient',
      message,
    };
  }
}
