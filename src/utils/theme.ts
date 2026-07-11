import type { Settings } from '../types';

export const applyTheme = (theme: Settings['theme']): void => {
  const resolved =
    theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
      : theme;
  document.documentElement.dataset.theme = resolved;
};
