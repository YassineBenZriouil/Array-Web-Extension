/*
 * Pre-paint theme (YBZ Design System: dark by default, `light` class on <html> for light).
 * Built as its own entry and emitted at the dist root as theme-init.js, loaded by a plain
 * <script src="/theme-init.js"> in the <head> of index.html and options.html, because MV3's
 * CSP forbids inline scripts. Keep this file free of imports and exports so the output is
 * a classic script. src/utils/theme.ts writes the value read here (localStorage "theme",
 * mirrored from Settings.theme in chrome.storage.sync).
 */
(() => {
  const read = (): string | null => {
    try {
      return localStorage.getItem('theme');
    } catch {
      return null;
    }
  };
  let theme = read();
  if (theme === 'system') {
    theme = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  const light = theme === 'light';
  if (light) document.documentElement.classList.add('light');
  document.documentElement.style.colorScheme = light ? 'light' : 'dark';
})();
