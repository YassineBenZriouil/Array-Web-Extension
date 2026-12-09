/**
 * True when every named `chrome.*` namespace is present. @types/chrome declares them
 * all as always defined, but outside the extension (Vitest, `npm run dev` in a normal
 * tab) the global is missing or only partially populated, so check at runtime.
 */
export const hasChromeApi = (...apis: (keyof typeof chrome)[]): boolean =>
  typeof chrome !== 'undefined' && apis.every((api) => api in chrome);
