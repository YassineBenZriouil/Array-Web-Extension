import type { GroupColor } from '../types';
import { definedTabIds, nonEmpty } from './arrays';
import { hasChromeApi } from './chromeApi';
import { LOCKS, withLock } from './lock';

const hasChromeTabs = (): boolean => hasChromeApi('tabs');

/**
 * Tabs the popup can offer for grouping. Cross-window mode only spans *normal* windows
 * (popup/app windows can't hold tab groups) with the same incognito state as the current
 * window, since Chrome refuses to group incognito and regular tabs together.
 */
export const getOpenTabs = async (crossWindow = false): Promise<chrome.tabs.Tab[]> => {
  if (!hasChromeTabs()) return [];
  if (!crossWindow) return await chrome.tabs.query({ currentWindow: true });
  const [tabs, current] = await Promise.all([
    chrome.tabs.query({ windowType: 'normal' }),
    hasChromeApi('windows') ? chrome.windows.getCurrent().catch(() => null) : Promise.resolve(null),
  ]);
  const incognito = current?.incognito ?? false;
  return tabs.filter((t) => t.incognito === incognito);
};

export const findExistingGroupByName = async (
  name: string,
  windowId?: number,
): Promise<chrome.tabGroups.TabGroup | null> => {
  if (!hasChromeApi('tabGroups')) return null;
  const groups = await chrome.tabGroups.query(windowId !== undefined ? { title: name, windowId } : { title: name });
  return groups[0] ?? null;
};

export interface GroupResult {
  groupId: number;
  /** The tab ids that were actually grouped (closed/foreign tabs dropped). */
  tabIds: number[];
  windowId: number;
}

/**
 * Low-level: groups `tabIds` under `name`, merging into an existing same-titled group *in
 * the target window* rather than creating a duplicate.
 *
 * - The target window is `windowId`, else the first live tab's window. The group is
 *   created there explicitly: Chrome otherwise uses the "current" window, which from the
 *   service worker is whichever window was last focused, pulling tabs across windows.
 * - Tabs that were closed since the caller looked, or whose incognito state differs from
 *   the target window, are dropped instead of failing the whole call.
 * - Returns null (nothing grouped) when no tab is left or the window is not a normal one.
 * - Serialised across popup and worker, so two callers can't both miss the existing
 *   group and create a duplicate.
 */
export const createTabGroupDetailed = async (
  name: string,
  tabIds: number[],
  color?: GroupColor,
  windowId?: number,
): Promise<GroupResult | null> => {
  if (!hasChromeApi('tabs', 'tabGroups') || tabIds.length === 0) return null;

  return await withLock(LOCKS.tabGroups, async () => {
    const wanted = new Set(tabIds);
    const liveTabs = (await chrome.tabs.query({})).filter((t) => t.id !== undefined && wanted.has(t.id));
    const anchor = (windowId === undefined ? undefined : liveTabs.find((t) => t.windowId === windowId)) ?? liveTabs[0];
    if (!anchor) return null;
    const targetWindowId = windowId ?? anchor.windowId;

    if (hasChromeApi('windows')) {
      const win = await chrome.windows.get(targetWindowId).catch(() => null);
      if (win?.type !== 'normal') return null;
    }

    const ids = nonEmpty(definedTabIds(liveTabs.filter((t) => t.incognito === anchor.incognito)));
    if (!ids) return null;

    const existing = await findExistingGroupByName(name, targetWindowId);
    const groupId = existing
      ? await chrome.tabs.group({ tabIds: ids, groupId: existing.id })
      : await chrome.tabs.group({ tabIds: ids, createProperties: { windowId: targetWindowId } });

    await chrome.tabGroups.update(groupId, {
      title: name,
      collapsed: false,
      ...(color ? { color } : {}),
    });
    return { groupId, tabIds: ids, windowId: targetWindowId };
  });
};

/** Backward-compatible wrapper around `createTabGroupDetailed`, returning just the group id. */
export const createTabGroupRaw = async (
  name: string,
  tabIds: number[],
  color?: GroupColor,
  windowId?: number,
): Promise<number | undefined> => (await createTabGroupDetailed(name, tabIds, color, windowId))?.groupId;

/** Like `ungroupTabs` but rejects on failure, so callers (undo) don't record work that didn't happen. */
export const ungroupTabsStrict = async (tabIds: number[]): Promise<void> => {
  const ids = nonEmpty(tabIds);
  if (!hasChromeTabs() || !ids) return;
  await chrome.tabs.ungroup(ids);
};

export const ungroupTabs = async (tabIds: number[]): Promise<void> => {
  const ids = nonEmpty(tabIds);
  if (!hasChromeTabs() || !ids) return;
  try {
    await chrome.tabs.ungroup(ids);
  } catch (e) {
    console.error('Failed to ungroup tabs', e);
  }
};

export const closeTabs = async (tabIds: number[]): Promise<void> => {
  if (!hasChromeTabs() || tabIds.length === 0) return;
  await chrome.tabs.remove(tabIds);
};

export const discardTabs = async (tabIds: number[]): Promise<void> => {
  if (!hasChromeTabs()) return;
  await Promise.all(
    tabIds.map((id) =>
      chrome.tabs.discard(id).catch((e: unknown) => {
        console.error('Failed to discard tab', id, e);
      }),
    ),
  );
};

export class PermissionDeniedError extends Error {
  constructor(permission: string) {
    super(`Array needs the "${permission}" permission for this. Allow it when Chrome asks.`);
    this.name = 'PermissionDeniedError';
  }
}

/**
 * `bookmarks` is an optional permission (requested on first use, not at install). The
 * chrome.bookmarks namespace only exists once it has been granted. Must be called
 * straight from a click handler, before any other await, to keep the user gesture.
 */
export const ensureBookmarksPermission = async (): Promise<boolean> => {
  if (hasChromeApi('bookmarks')) return true;
  if (!hasChromeApi('permissions')) return false;
  const granted = await chrome.permissions.request({ permissions: ['bookmarks'] }).catch((e: unknown) => {
    console.error('Bookmark permission request failed', e);
    return false;
  });
  return granted && hasChromeApi('bookmarks');
};

/** Rejects with `PermissionDeniedError` when the user declines the bookmarks permission. */
export const bookmarkTabsAsFolder = async (
  folderName: string,
  tabs: chrome.tabs.Tab[],
): Promise<void> => {
  if (typeof chrome === 'undefined') return;
  if (!(await ensureBookmarksPermission())) throw new PermissionDeniedError('bookmarks');
  const folder = await chrome.bookmarks.create({ title: folderName });
  await Promise.all(
    tabs
      .filter((t) => !!t.url)
      .map((t) => chrome.bookmarks.create({ parentId: folder.id, title: t.title, url: t.url })),
  );
};

export const moveGroupToNewWindow = async (groupId: number): Promise<void> => {
  if (!hasChromeApi('tabGroups', 'tabs', 'windows')) return;

  const [group, tabs] = await Promise.all([
    chrome.tabGroups.get(groupId),
    chrome.tabs.query({ groupId }),
  ]);
  const ids = nonEmpty(definedTabIds(tabs));
  if (!ids) return;
  const [firstId, ...restIds] = ids;

  const newWindow = await chrome.windows.create({ tabId: firstId, focused: true });
  if (newWindow?.id === undefined) return;
  const windowId = newWindow.id;
  if (restIds.length > 0) {
    await chrome.tabs.move(restIds, { windowId, index: -1 });
  }
  // Without an explicit windowId, Chrome creates the group in the *current* window
  // (the popup's), which would pull the tabs straight back out of the new window.
  const newGroupId = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId } });
  await chrome.tabGroups.update(newGroupId, { title: group.title, color: group.color });
};

export const renameGroup = async (groupId: number, name: string): Promise<void> => {
  if (!hasChromeApi('tabGroups')) return;
  await chrome.tabGroups.update(groupId, { title: name });
};

export const recolorGroup = async (groupId: number, color: GroupColor): Promise<void> => {
  if (!hasChromeApi('tabGroups')) return;
  await chrome.tabGroups.update(groupId, { color });
};

export const setGroupCollapsed = async (groupId: number, collapsed: boolean): Promise<void> => {
  if (!hasChromeApi('tabGroups')) return;
  await chrome.tabGroups.update(groupId, { collapsed });
};

export const closeGroup = async (groupId: number): Promise<void> => {
  if (!hasChromeApi('tabs')) return;
  const tabs = await chrome.tabs.query({ groupId });
  await closeTabs(definedTabIds(tabs));
};

/** Merges group B's tabs into group A, then group B disappears once empty. */
export const mergeGroups = async (targetGroupId: number, sourceGroupId: number): Promise<void> => {
  if (!hasChromeApi('tabs')) return;
  const tabs = await chrome.tabs.query({ groupId: sourceGroupId });
  const ids = nonEmpty(definedTabIds(tabs));
  if (ids) {
    await chrome.tabs.group({ tabIds: ids, groupId: targetGroupId });
  }
};
