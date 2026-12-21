import { ConvexHttpClient } from 'convex/browser';
import { api } from '../../convex/_generated/api';
import { getAppMode, type AppMode } from './local-storage';

export const LOCAL_USER_COUNTED_KEY = 'bb_local_counted';

const PRODUCTION_HOSTS = new Set([
  'www.brutebookmarks.com',
  'brutebookmarks.com',
]);

export interface LocalUserCountInput {
  hostname: string | undefined;
  convexUrl: string | undefined;
  appMode: AppMode | null;
  alreadyCounted: boolean;
}

export function shouldCountLocalUser(input: LocalUserCountInput): boolean {
  if (!input.hostname || !PRODUCTION_HOSTS.has(input.hostname)) return false;
  if (!input.convexUrl) return false;
  if (input.appMode !== 'local') return false;
  if (input.alreadyCounted) return false;
  return true;
}

export async function maybeCountLocalUser(): Promise<void> {
  try {
    const hostname = globalThis.location?.hostname;
    const convexUrl = import.meta.env.VITE_CONVEX_URL;
    const appMode = getAppMode();
    const alreadyCounted = localStorage.getItem(LOCAL_USER_COUNTED_KEY) === '1';

    if (!shouldCountLocalUser({ hostname, convexUrl, appMode, alreadyCounted })) {
      return;
    }

    // Set the flag before sending for simple, best-effort deduplication across
    // rapid saves and multiple tabs; clear it if delivery fails so a later
    // online save can retry.
    localStorage.setItem(LOCAL_USER_COUNTED_KEY, '1');
    try {
      const client = new ConvexHttpClient(convexUrl);
      await client.mutation(api.stats.recordLocalUser, {});
    } catch {
      try {
        localStorage.removeItem(LOCAL_USER_COUNTED_KEY);
      } catch {
        // Ignore storage errors so offline local mode never fails.
      }
    }
  } catch {
    // Ignore environment or storage errors (e.g., Node tests or private browsing).
  }
}
