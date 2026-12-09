/** A non-empty tuple, as required by chrome.tabs.group / chrome.tabs.ungroup. */
export type NonEmptyArray<T> = [T, ...T[]];

/** Narrows an array to a non-empty tuple, or returns null when it is empty. */
export const nonEmpty = <T>(items: readonly T[]): NonEmptyArray<T> | null => {
  const [first, ...rest] = items;
  return first === undefined ? null : [first, ...rest];
};

/** Collects the defined `id` of each tab, skipping tabs Chrome reports without one. */
export const definedTabIds = (tabs: readonly chrome.tabs.Tab[]): number[] =>
  tabs.flatMap((t) => (t.id === undefined ? [] : [t.id]));
