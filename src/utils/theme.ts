import type { Settings } from '../types';

/**
 * YBZ Design System theming: dark is the default, light is the `light` class on <html>.
 *
 * `Settings.theme` (chrome.storage.sync) is the source of truth so the choice roams with
 * the Chrome profile. It is mirrored to `localStorage.theme`, which `src/theme-init.ts`
 * reads before first paint (MV3 forbids inline scripts, so that file is its own entry).
 */
export type ThemeChoice = Settings['theme'];
export type ResolvedTheme = 'dark' | 'light';

const STORAGE_KEY = 'theme';
const LIGHT_QUERY = '(prefers-color-scheme: light)';

let current: ThemeChoice = 'dark';
let systemListenerAttached = false;

const systemPrefersLight = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(LIGHT_QUERY).matches;

export const resolveTheme = (theme: ThemeChoice): ResolvedTheme =>
  theme === 'system' ? (systemPrefersLight() ? 'light' : 'dark') : theme;

const paint = (): void => {
  if (typeof document === 'undefined') return;
  const light = resolveTheme(current) === 'light';
  const root = document.documentElement;
  root.classList.toggle('light', light);
  root.style.colorScheme = light ? 'light' : 'dark';
};

const attachSystemListener = (): void => {
  if (systemListenerAttached || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
  systemListenerAttached = true;
  // "Auto" is live: re-apply when the OS switches while the setting is `system`.
  window.matchMedia(LIGHT_QUERY).addEventListener('change', () => {
    if (current === 'system') paint();
  });
};

/** Reads the mirrored choice (what theme-init.ts painted), defaulting to dark. */
export const readStoredTheme = (): ThemeChoice => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
  } catch {
    // Storage blocked: fall back to the default.
  }
  return 'dark';
};

export const applyTheme = (theme: ThemeChoice): void => {
  current = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Storage blocked: the class below still applies for this page.
  }
  attachSystemListener();
  paint();
};
