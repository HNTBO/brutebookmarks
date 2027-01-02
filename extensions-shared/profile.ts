import type { ActionIconGlyph } from './action-icon';

/** What differs between the two extensions in the code they share. */
export interface ExtensionProfile {
  glyph: ActionIconGlyph;
  /** Where this extension caches the app's theme. */
  themeCacheKey: string;
  /** Saving to a signed-out local library: Quick Save only. */
  localQuickSave: boolean;
}

export const QUICK_SAVE: ExtensionProfile = { glyph: 'quicksave', themeCacheKey: 'bb_cached_theme', localQuickSave: true };
export const NEW_TAB: ExtensionProfile = { glyph: 'newtab', themeCacheKey: 'bb_ntp_cached_theme', localQuickSave: false };
