/*
 * tldts ships a prebuilt, minified ESM bundle whose public-suffix data is packed
 * (~139 kB) — about half the size of what bundling its `module` entry produces, where
 * the suffix trie is emitted as large numeric array literals (~284 kB chunk). It has
 * the same API as the package root, so re-use those types. See src/utils/domain.ts.
 */
declare module 'tldts/dist/index.esm.min.js' {
  export * from 'tldts';
}
