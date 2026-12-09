/*
 * Serialises read-modify-write sequences on chrome.storage (and other shared state).
 *
 * The popup, options page and background service worker are separate JS contexts that
 * all write the same storage keys, so an in-memory mutex alone can't stop lost updates.
 * The Web Locks API is shared by every context of the same origin (chrome-extension://<id>),
 * so it serialises across all three. Where it is missing (Vitest under Node, very old
 * runtimes) we fall back to a per-context promise chain.
 */

const chains = new Map<string, Promise<unknown>>();

const lockManager = (): LockManager | null =>
  typeof navigator !== 'undefined' && 'locks' in navigator ? navigator.locks : null;

/** Runs `fn` exclusively with respect to every other `withLock` caller using the same name. */
export const withLock = async <T>(name: string, fn: () => Promise<T>): Promise<T> => {
  const locks = lockManager();
  const key = `array:${name}`;
  if (locks) return await locks.request(key, fn);

  const previous = chains.get(key) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  // The chain itself must never reject, or every later caller would inherit the error.
  chains.set(
    key,
    run.catch(() => undefined),
  );
  return await run;
};

export const LOCKS = {
  history: 'history',
  stats: 'stats',
  activityLog: 'activity-log',
  sessions: 'sessions',
  tabGroups: 'tab-groups',
  alarms: 'alarms',
  contextMenus: 'context-menus',
} as const;
