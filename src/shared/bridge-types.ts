/**
 * Message types for the extension bridge protocol, as the app sends and reads
 * them (src/utils/extension-bridge.ts, src/auth/clerk.ts, src/main.ts).
 *
 * The extensions do not import this file: quicksave/ and newtab/ build on their
 * own, and their content scripts (src/entrypoints/content.ts) restate the same
 * message shapes. Keep them in step when a message changes.
 */

export const BRIDGE_VERSION = 1;

// --- Page ↔ Content Script (window.postMessage) ---

/** Page → Content script: send auth token */
export interface BridgeMsgAuth {
  type: 'BB_EXT_AUTH';
  v: typeof BRIDGE_VERSION;
  token: string;
}

/** Page → Content script: request browser bookmarks */
export interface BridgeMsgRequestBookmarks {
  type: 'BB_EXT_REQUEST_BOOKMARKS';
  v: typeof BRIDGE_VERSION;
  requestId: string;
}

/** Content script → Page: browser bookmarks result */
export interface BridgeMsgBookmarksResult {
  type: 'BB_EXT_BOOKMARKS_RESULT';
  requestId: string;
  success: boolean;
  bookmarks?: unknown[];
  error?: string;
}

/** Page → Content script: disconnect (sign out) */
export interface BridgeMsgDisconnect {
  type: 'BB_EXT_DISCONNECT';
  v: typeof BRIDGE_VERSION;
}

/** Page → Content script: current theme/accent preferences */
export interface BridgeMsgTheme {
  type: 'BB_EXT_THEME';
  v: typeof BRIDGE_VERSION;
  theme: 'dark' | 'light' | 'auto';
  resolvedTheme: 'dark' | 'light';
  accentColorDark: string | null;
  accentColorLight: string | null;
}

export interface BridgeLocalBookmark {
  id: string;
  title: string;
  url: string;
  iconPath?: string | null;
  importedFavicon?: true;
  order?: number;
}

export interface BridgeLocalCategory {
  id: string;
  name: string;
  order?: number;
  groupId?: string;
  bookmarks: BridgeLocalBookmark[];
}

export interface BridgeLocalQuickSave {
  id: string;
  categoryId: string;
  categoryName?: string;
  title: string;
  url: string;
  createdAt: number;
}

export interface BridgeLocalSnapshot {
  version: 1;
  updatedAt: number;
  categories: BridgeLocalCategory[];
}

/** Page → Content script: publish local-mode categories to the extension. */
export interface BridgeMsgLocalSnapshot {
  type: 'BB_EXT_LOCAL_SNAPSHOT';
  v: typeof BRIDGE_VERSION;
  categories: BridgeLocalCategory[];
}

/** Content script → Page: queued local Quick Saves. */
export interface BridgeMsgLocalPendingResult {
  type: 'BB_EXT_LOCAL_PENDING_RESULT';
  requestId: string;
  success: boolean;
  saves?: BridgeLocalQuickSave[];
  error?: string;
}

/** Content script → Page: extension local snapshot and queued saves. */
export interface BridgeMsgLocalDataResult {
  type: 'BB_EXT_LOCAL_DATA_RESULT';
  requestId: string;
  success: boolean;
  snapshot?: BridgeLocalSnapshot | null;
  pending?: BridgeLocalQuickSave[];
  error?: string;
}

/** Page → Content script: acknowledge queued saves merged into local data. */
export interface BridgeMsgLocalPendingAck {
  type: 'BB_EXT_LOCAL_PENDING_ACK';
  v: typeof BRIDGE_VERSION;
  ids: string[];
}

/** Content script → Page: a local Quick Save was just created. */
export interface BridgeMsgLocalSaveNow {
  type: 'BB_EXT_LOCAL_SAVE_NOW';
  v: typeof BRIDGE_VERSION;
  save: BridgeLocalQuickSave;
}
