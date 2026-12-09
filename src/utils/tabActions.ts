import type { GroupColor } from '../types';
import { definedTabIds, nonEmpty } from './arrays';
import { hasChromeApi } from './chromeApi';

const hasChromeTabs = (): boolean => hasChromeApi('tabs');

export const getOpenTabs = async (crossWindow = false): Promise<chrome.tabs.Tab[]> => {
  if (!hasChromeTabs()) return [];
  return await chrome.tabs.query(crossWindow ? {} : { currentWindow: true });
};

export const findExistingGroupByName = async (
  name: string,
  windowId?: number,
): Promise<chrome.tabGroups.TabGroup | null> => {
  if (!hasChromeApi('tabGroups')) return null;
  const groups = await chrome.tabGroups.query(windowId ? { title: name, windowId } : { title: name });
  return groups[0] ?? null;
};

/** Low-level: creates a brand new group, or merges into an existing group with the same title. */
export const createTabGroupRaw = async (
  name: string,
  tabIds: number[],
  color?: GroupColor,
): Promise<number | undefined> => {
  const ids = nonEmpty(tabIds);
  if (!hasChromeApi('tabs', 'tabGroups') || !ids) return undefined;

  const existing = await findExistingGroupByName(name);
  const groupId = existing
    ? await chrome.tabs.group({ tabIds: ids, groupId: existing.id })
    : await chrome.tabs.group({ tabIds: ids });

  await chrome.tabGroups.update(groupId, {
    title: name,
    collapsed: false,
    ...(color ? { color } : {}),
  });
  return groupId;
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

export const bookmarkTabsAsFolder = async (
  folderName: string,
  tabs: chrome.tabs.Tab[],
): Promise<void> => {
  if (!hasChromeApi('bookmarks')) return;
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
