import { useSyncExternalStore } from 'react';
import type { ResolvedTheme } from '../utils/theme';

// The theme actually on screen, read from the `light` class on <html> (set by
// theme-init.ts and utils/theme.ts). Re-reads whenever that class changes.
const subscribe = (onChange: () => void): (() => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => {
    observer.disconnect();
  };
};

const getSnapshot = (): ResolvedTheme => (document.documentElement.classList.contains('light') ? 'light' : 'dark');

export const useResolvedTheme = (): ResolvedTheme => useSyncExternalStore(subscribe, getSnapshot, () => 'dark');
