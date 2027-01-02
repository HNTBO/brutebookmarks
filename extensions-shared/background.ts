import { storeToken, clearToken, getAppUrl, isAcceptableAppToken } from './auth';
import { getFreshChromiumConvexToken } from './chromium-clerk';
import { updateActionIconForTheme, type ActionIconTheme } from './action-icon';
import {
  ackPendingLocalQuickSaves,
  clearLocalQuickSaveData,
  getLocalSnapshot,
  getPendingLocalQuickSaves,
  saveLocalBookmark,
  storeLocalSnapshot,
  type LocalCategory,
  type LocalQuickSave,
} from './local-quick-save';
import type { ExtensionProfile } from './profile';

async function applyCachedActionIcon({ themeCacheKey, glyph }: ExtensionProfile): Promise<void> {
  try {
    const result = await browser.storage.local.get(themeCacheKey);
    const cached = result[themeCacheKey] as ActionIconTheme | undefined;
    if (cached) await updateActionIconForTheme(cached, glyph);
  } catch {
    // Non-critical: keep the packaged static icon.
  }
}

async function applyThemeMessage(theme: ActionIconTheme, { themeCacheKey, glyph }: ExtensionProfile): Promise<void> {
  await browser.storage.local.set({ [themeCacheKey]: theme });
  await updateActionIconForTheme(theme, glyph);
}

function getTabOrigin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

async function getOpenBruteBookmarksTabs() {
  const appOrigin = getTabOrigin(await getAppUrl());
  // The Vite dev server is an app tab only in development builds; in
  // production another project on that port must never be reloaded or sent
  // a saved page (#63).
  const allowedOrigins = new Set([
    'https://brutebookmarks.com',
    'https://www.brutebookmarks.com',
    ...(import.meta.env.MODE === 'development' ? ['http://localhost:5173'] : []),
  ]);
  if (appOrigin) allowedOrigins.add(appOrigin);

  const tabs = await browser.tabs.query({});
  return tabs.filter((tab) => allowedOrigins.has(getTabOrigin(tab.url) ?? ''));
}

async function notifyOpenBruteBookmarksTabs(message: unknown, options: { reloadOnFailure?: boolean } = {}): Promise<void> {
  const tabs = await getOpenBruteBookmarksTabs();
  await Promise.all(tabs.map((tab) => {
    if (!tab.id) return Promise.resolve();
    return browser.tabs.sendMessage(tab.id, message).catch(() => {
      if (options.reloadOnFailure && tab.id) {
        return browser.tabs.reload(tab.id).catch(() => {});
      }
    });
  }));
}

function makeLocalQuickSaveHash(save: LocalQuickSave): string {
  return `#bb-quick-save=${encodeURIComponent(JSON.stringify(save))}`;
}

async function deliverLocalSaveViaTabHash(save: LocalQuickSave): Promise<void> {
  const tabs = await getOpenBruteBookmarksTabs();
  await Promise.all(tabs.map((tab) => {
    if (!tab.id || !tab.url) return Promise.resolve();
    try {
      const url = new URL(tab.url);
      url.hash = makeLocalQuickSaveHash(save);
      return browser.tabs.update(tab.id, { url: url.toString() }).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  }));
}

async function notifyOpenBruteBookmarksTabsOfLocalSave(save: LocalQuickSave): Promise<void> {
  await notifyOpenBruteBookmarksTabs({ type: 'BB_LOCAL_SAVE_NOW', save }, { reloadOnFailure: true });
  await deliverLocalSaveViaTabHash(save);
}

export function startBackground(profile: ExtensionProfile): void {
  applyCachedActionIcon(profile);
  browser.runtime.onStartup?.addListener(() => {
    applyCachedActionIcon(profile);
  });
  browser.runtime.onInstalled?.addListener(() => {
    applyCachedActionIcon(profile);
    // Earlier New Tab versions kept a copy of the local library they never used.
    if (!profile.localQuickSave) void clearLocalQuickSaveData();
  });

  browser.runtime.onMessage.addListener(
    (
      message: {
        type: string;
        token?: string;
        theme?: ActionIconTheme['theme'];
        resolvedTheme?: ActionIconTheme['resolvedTheme'];
        accentColorDark?: string | null;
        accentColorLight?: string | null;
        categories?: LocalCategory[];
        categoryId?: string;
        title?: string;
        url?: string;
        ids?: string[];
      },
      _sender,
      sendResponse,
    ) => {
      if (message.type === 'BB_GET_AUTH_TOKEN') {
        getFreshChromiumConvexToken()
          .then(async (result) => {
            if (result.ok) {
              await storeToken(result.token);
              sendResponse({ success: true, token: result.token });
              return;
            }
            sendResponse({
              success: false,
              token: null,
              reason: result.reason,
              error: result.message,
            });
          })
          .catch((err) => {
            console.error('[Background] Chromium auth refresh failed:', err);
            sendResponse({ success: false, token: null, error: String(err) });
          });
        return true;
      }

      if (message.type === 'BB_AUTH_TOKEN' && message.token) {
        // Accept only a current token from our own Clerk issuer (#49): a page
        // script can't plant an arbitrary string as the user's credential.
        if (!isAcceptableAppToken(message.token)) {
          sendResponse({ success: false, error: 'Rejected token' });
          return false;
        }
        storeToken(message.token).then(() => {
          sendResponse({ success: true });
        });
        return true; // async response
      }

      if (message.type === 'BB_DISCONNECT') {
        // Signing out removes the account's data too: the token and the New
        // Tab fallback snapshot of the library (harmless when absent).
        Promise.all([
          clearToken(),
          browser.storage.local.remove('bb_ntp_fallback_snapshot'),
        ]).then(() => {
          sendResponse({ success: true });
        });
        return true;
      }

      if (message.type === 'BB_REQUEST_BOOKMARKS') {
        browser.bookmarks
          .getTree()
          .then((tree) => {
            sendResponse({ success: true, bookmarks: tree });
          })
          .catch((err) => {
            sendResponse({ success: false, error: String(err) });
          });
        return true; // async response
      }

      if (message.type === 'BB_THEME') {
        if (message.theme !== 'dark' && message.theme !== 'light' && message.theme !== 'auto') {
          sendResponse({ success: false, error: 'Invalid theme' });
          return true;
        }
        applyThemeMessage({
          theme: message.theme,
          resolvedTheme: message.resolvedTheme === 'dark' || message.resolvedTheme === 'light'
            ? message.resolvedTheme
            : undefined,
          accentColorDark: typeof message.accentColorDark === 'string' ? message.accentColorDark : null,
          accentColorLight: typeof message.accentColorLight === 'string' ? message.accentColorLight : null,
        }, profile)
          .then(() => sendResponse({ success: true }))
          .catch((err) => sendResponse({ success: false, error: String(err) }));
        return true;
      }

      if (!profile.localQuickSave) return;

      if (message.type === 'BB_LOCAL_SNAPSHOT') {
        storeLocalSnapshot(Array.isArray(message.categories) ? message.categories : [])
          .then(() => sendResponse({ success: true }))
          .catch((err) => sendResponse({ success: false, error: String(err) }));
        return true;
      }

      if (message.type === 'BB_LOCAL_GET_DATA') {
        Promise.all([getLocalSnapshot(), getPendingLocalQuickSaves()])
          .then(([snapshot, pending]) => sendResponse({ success: true, snapshot, pending }))
          .catch((err) => sendResponse({ success: false, error: String(err) }));
        return true;
      }

      if (message.type === 'BB_LOCAL_SAVE_BOOKMARK') {
        if (!message.categoryId || !message.title || !message.url) {
          sendResponse({ success: false, error: 'Missing bookmark data' });
          return true;
        }
        saveLocalBookmark(message.categoryId, message.title, message.url)
          .then(async (pending) => {
            await notifyOpenBruteBookmarksTabsOfLocalSave(pending);
            sendResponse({ success: true, pending });
          })
          .catch((err) => sendResponse({ success: false, error: String(err) }));
        return true;
      }

      if (message.type === 'BB_LOCAL_GET_PENDING_SAVES') {
        getPendingLocalQuickSaves()
          .then((saves) => sendResponse({ success: true, saves }))
          .catch((err) => sendResponse({ success: false, error: String(err) }));
        return true;
      }

      if (message.type === 'BB_LOCAL_ACK_PENDING_SAVES') {
        ackPendingLocalQuickSaves(Array.isArray(message.ids) ? message.ids : [])
          .then(() => sendResponse({ success: true }))
          .catch((err) => sendResponse({ success: false, error: String(err) }));
        return true;
      }
    },
  );
}
