import { savePreferencesToConvex } from '../data/store';
import { applyWireframeToDOM } from './preferences';
import { pushUndo } from './undo';
import { updateAccentFavicon } from './favicon';
import { syncExtensionThemePreference } from '../utils/extension-bridge';

export type ThemeMode = 'dark' | 'light' | 'auto';
export type ResolvedTheme = 'dark' | 'light';

let currentTheme: ThemeMode | null = null;
let systemThemeQuery: MediaQueryList | null = null;
let systemThemeListenerAttached = false;

function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'dark' || value === 'light' || value === 'auto';
}

function getSystemThemeQuery(): MediaQueryList {
  if (!systemThemeQuery) {
    systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
  }
  return systemThemeQuery;
}

function getSystemTheme(): ResolvedTheme {
  return getSystemThemeQuery().matches ? 'dark' : 'light';
}

export function getTheme(): ThemeMode {
  if (currentTheme === null) {
    const stored = localStorage.getItem('theme');
    currentTheme = isThemeMode(stored) ? stored : 'dark';
  }
  return currentTheme;
}

export function getResolvedTheme(): ResolvedTheme {
  const theme = getTheme();
  return theme === 'auto' ? getSystemTheme() : theme;
}

function getAppliedResolvedTheme(): ResolvedTheme {
  const applied = document.documentElement.getAttribute('data-theme');
  return applied === 'light' || applied === 'dark' ? applied : getResolvedTheme();
}

function syncThemeToExtension(): void {
  syncExtensionThemePreference(getTheme(), getResolvedTheme(), getAccentColorDark(), getAccentColorLight());
}

export function getAccentColorDark(): string | null {
  return localStorage.getItem('accentColor_dark');
}

export function getAccentColorLight(): string | null {
  return localStorage.getItem('accentColor_light');
}

function setThemeDirectly(theme: ThemeMode): void {
  currentTheme = theme;
  applyThemeToDOM();
  localStorage.setItem('theme', currentTheme);
  applyWireframeToDOM();
  savePreferencesToConvex();
}

export function toggleTheme(): void {
  const oldTheme = getTheme();
  currentTheme = oldTheme === 'light' ? 'dark' : oldTheme === 'dark' ? 'auto' : 'light';
  applyThemeToDOM();
  localStorage.setItem('theme', currentTheme);
  // Re-apply wireframe for the new theme (each theme has its own wireframe state)
  applyWireframeToDOM();
  savePreferencesToConvex();
  const newTheme = currentTheme;
  pushUndo({
    undo: () => setThemeDirectly(oldTheme),
    redo: () => setThemeDirectly(newTheme),
  });
}

/** Only hex colours become --accent, as theme-init.js already requires (#65). */
function validAccent(color: string | null): string | null {
  return color && /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(color) ? color : null;
}

/** Apply theme from Convex subscription — updates state + DOM + localStorage, no save back. */
export function applyTheme(theme: ThemeMode, accentDarkInput: string | null, accentLightInput: string | null): void {
  currentTheme = theme;
  localStorage.setItem('theme', currentTheme);
  const accentDark = validAccent(accentDarkInput);
  const accentLight = validAccent(accentLightInput);

  if (accentDark) {
    localStorage.setItem('accentColor_dark', accentDark);
  } else {
    localStorage.removeItem('accentColor_dark');
  }
  if (accentLight) {
    localStorage.setItem('accentColor_light', accentLight);
  } else {
    localStorage.removeItem('accentColor_light');
  }

  applyThemeToDOM();
}

function applyThemeToDOM(): void {
  ensureSystemThemeListener();
  const resolvedTheme = getResolvedTheme();
  document.documentElement.setAttribute('data-theme', resolvedTheme);

  syncThemeButtons();

  const storageKey = `accentColor_${resolvedTheme}`;
  const savedAccent = validAccent(localStorage.getItem(storageKey));
  const picker = document.getElementById('accent-color-picker') as HTMLInputElement | null;

  if (savedAccent) {
    document.documentElement.style.setProperty('--accent', savedAccent);
    if (picker) picker.value = savedAccent;
  } else {
    document.documentElement.style.removeProperty('--accent');
    if (picker) {
      setTimeout(() => {
        picker.value = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      }, 50);
    }
  }
  updateAccentFavicon();
  syncThemeToExtension();
}

function ensureSystemThemeListener(): void {
  if (systemThemeListenerAttached) return;
  systemThemeListenerAttached = true;

  getSystemThemeQuery().addEventListener('change', () => {
    if (getTheme() !== 'auto') return;
    applyThemeToDOM();
    applyWireframeToDOM();
  });
}

function getThemeIcon(theme: ThemeMode): string {
  if (theme === 'light') return '☀';
  if (theme === 'dark') return '☾';
  return '<span class="theme-auto-icon">A</span>';
}

function syncThemeButtons(): void {
  const icon = getThemeIcon(getTheme());
  const label = `Theme: ${getTheme()}`;
  for (const id of ['theme-toggle-btn', 'mobile-theme-btn']) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    btn.innerHTML = icon;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  }
}

export function updateAccentColor(color: string): void {
  const theme = getAppliedResolvedTheme();
  setAccentColorForTheme(theme, color);
}

function setAccentColorForTheme(theme: ResolvedTheme, color: string): void {
  if (!validAccent(color)) return;
  if (getAppliedResolvedTheme() === theme) {
    document.documentElement.style.setProperty('--accent', color);
    updateAccentFavicon();
  }
  localStorage.setItem(`accentColor_${theme}`, color);
  syncThemeToExtension();
  savePreferencesToConvex();
}

/** The same colour with another hue, or null when it isn't #rgb or #rrggbb. */
function withHue(hex: string, hue: number): string | null {
  const match = hex.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return null;
  const digits = match[1].length === 3 ? match[1].replace(/./g, '$&$&') : match[1];
  const rgb = [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16) / 255);
  const l = (Math.max(...rgb) + Math.min(...rgb)) / 2;
  const a = (Math.max(...rgb) - Math.min(...rgb)) / 2;
  const channel = (n: number): string => {
    const k = (n + hue / 30) % 12;
    const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

export function randomizeAccentHue(): void {
  const theme = getAppliedResolvedTheme();
  const oldColor = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  const newColor = withHue(oldColor, Math.floor(Math.random() * 360));
  if (!newColor) return;

  updateAccentColor(newColor);
  pushUndo({
    undo: () => { setAccentColorForTheme(theme, oldColor); syncPickerToAccent(oldColor); },
    redo: () => { setAccentColorForTheme(theme, newColor); syncPickerToAccent(newColor); },
  });
}

function syncPickerToAccent(color: string): void {
  const picker = document.getElementById('accent-color-picker') as HTMLInputElement | null;
  if (picker) picker.value = color;
}

export function resetAccentColor(): void {
  const theme = getAppliedResolvedTheme();
  const storageKey = `accentColor_${theme}`;
  const oldColor = localStorage.getItem(storageKey);
  localStorage.removeItem(storageKey);
  document.documentElement.style.removeProperty('--accent');

  setTimeout(() => {
    const defaultColor = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    const picker = document.getElementById('accent-color-picker') as HTMLInputElement | null;
    if (picker) picker.value = defaultColor;
    updateAccentFavicon();
  }, 10);
  syncThemeToExtension();
  savePreferencesToConvex();
  if (oldColor) {
    pushUndo({
      undo: () => { setAccentColorForTheme(theme, oldColor); syncPickerToAccent(oldColor); },
      redo: () => resetAccentColor(),
    });
  }
}

export function syncThemeUI(): void {
  applyThemeToDOM();
  const picker = document.getElementById('accent-color-picker') as HTMLInputElement | null;
  if (picker) {
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    picker.value = accent;
  }
}
