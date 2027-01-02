import { runAuthenticatedRequest } from './api';
import { updateActionIconForTheme, type ActionIconTheme } from './action-icon';
import type { ExtensionProfile } from './profile';

interface CachedTheme extends ActionIconTheme {
  wireframe?: boolean;
}

export async function applyCachedTheme(profile: ExtensionProfile): Promise<void> {
  const result = await browser.storage.local.get(profile.themeCacheKey);
  const cached = result[profile.themeCacheKey] as CachedTheme | undefined;
  if (cached) applyTheme(cached, profile);
}

export async function fetchAndCacheTheme(profile: ExtensionProfile): Promise<void> {
  try {
    const prefs = await runAuthenticatedRequest(
      (client) => client.query('preferences:get' as any, {}) as Promise<any>,
    );
    if (!prefs) return;

    const theme = prefs.theme === 'light' || prefs.theme === 'auto' ? prefs.theme : 'dark';
    const cached: CachedTheme = {
      theme,
      accentColorDark: isCssColor(prefs.accentColorDark) ? prefs.accentColorDark : null,
      accentColorLight: isCssColor(prefs.accentColorLight) ? prefs.accentColorLight : null,
      wireframe: resolveTheme(theme) === 'dark' ? !!prefs.wireframeDark : !!prefs.wireframeLight,
    };

    await browser.storage.local.set({ [profile.themeCacheKey]: cached });
    applyTheme(cached, profile);
  } catch {
    // Non-critical: keep the cached theme or the defaults.
  }
}

function applyTheme(theme: CachedTheme, profile: ExtensionProfile): void {
  const root = document.documentElement;
  const resolvedTheme = resolveTheme(theme.theme);
  if (resolvedTheme === 'light') {
    root.setAttribute('data-theme', 'light');
  } else {
    root.removeAttribute('data-theme');
  }

  const accentColor = resolvedTheme === 'dark' ? theme.accentColorDark : theme.accentColorLight;
  if (accentColor) {
    root.style.setProperty('--accent', accentColor);
  } else {
    root.style.removeProperty('--accent');
  }
  root.toggleAttribute('data-wireframe', !!theme.wireframe);
  updateActionIconForTheme(theme, profile.glyph).catch(() => {
    // Non-critical: the packaged static toolbar icon remains the fallback.
  });
}

function resolveTheme(theme: CachedTheme['theme']): 'dark' | 'light' {
  if (theme !== 'auto') return theme;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function isCssColor(value: unknown): value is string {
  return typeof value === 'string' && CSS.supports('color', value);
}
