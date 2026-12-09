import type { GroupColor } from '../types';

const hasChromeTabs = () => typeof chrome !== 'undefined' && !!chrome.tabs;

export const getOpenTabs = async (crossWindow = false): Promise<chrome.tabs.Tab[]> => {
  if (!hasChromeTabs() || !chrome.tabs.query) return [];
  return await chrome.tabs.query(crossWindow ? {} : { currentWindow: true });
};

export const findExistingGroupByName = async (
  name: string,
  windowId?: number,
): Promise<chrome.tabGroups.TabGroup | null> => {
  if (typeof chrome === 'undefined' || !chrome.tabGroups) return null;
  const groups = await chrome.tabGroups.query(windowId ? { title: name, windowId } : { title: name });
  return groups[0] ?? null;
};

/** Low-level: creates a brand new group, or merges into an existing group with the same title. */
export const createTabGroupRaw = async (
  name: string,
  tabIds: number[],
  color?: GroupColor,
): Promise<number | undefined> => {
  if (!hasChromeTabs() || !chrome.tabGroups || tabIds.length === 0) return undefined;

  const existing = await findExistingGroupByName(name);
  const groupId = existing
    ? await chrome.tabs.group({ tabIds: tabIds as [number, ...number[]], groupId: existing.id })
    : await chrome.tabs.group({ tabIds: tabIds as [number, ...number[]] });

  await chrome.tabGroups.update(groupId, {
    title: name,
    collapsed: false,
    ...(color ? { color } : {}),
  });
  return groupId;
};

export const ungroupTabs = async (tabIds: number[]): Promise<void> => {
  if (!hasChromeTabs() || tabIds.length === 0) return;
  try {
    await chrome.tabs.ungroup(tabIds as [number, ...number[]]);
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
      chrome.tabs.discard(id).catch((e) => console.error('Failed to discard tab', id, e)),
    ),
  );
};

export const bookmarkTabsAsFolder = async (
  folderName: string,
  tabs: chrome.tabs.Tab[],
): Promise<void> => {
  if (typeof chrome === 'undefined' || !chrome.bookmarks) return;
  const folder = await chrome.bookmarks.create({ title: folderName });
  await Promise.all(
    tabs
      .filter((t) => !!t.url)
      .map((t) => chrome.bookmarks.create({ parentId: folder.id, title: t.title, url: t.url })),
  );
};

export const moveGroupToNewWindow = async (groupId: number): Promise<void> => {
  if (typeof chrome === 'undefined' || !chrome.tabGroups || !chrome.tabs || !chrome.windows) return;

  const [group, tabs] = await Promise.all([
    chrome.tabGroups.get(groupId),
    chrome.tabs.query({ groupId }),
  ]);
  const ids = tabs.map((t) => t.id).filter((id): id is number => id !== undefined);
  if (ids.length === 0) return;

  const newWindow = await chrome.windows.create({ tabId: ids[0], focused: true });
  if (!newWindow) return;
  if (ids.length > 1) {
    await chrome.tabs.move(ids.slice(1), { windowId: newWindow.id, index: -1 });
  }
  const newGroupId = await chrome.tabs.group({ tabIds: ids as [number, ...number[]] });
  await chrome.tabGroups.update(newGroupId, { title: group.title, color: group.color });
};

export const renameGroup = async (groupId: number, name: string): Promise<void> => {
  if (typeof chrome === 'undefined' || !chrome.tabGroups) return;
  await chrome.tabGroups.update(groupId, { title: name });
};

export const recolorGroup = async (groupId: number, color: GroupColor): Promise<void> => {
  if (typeof chrome === 'undefined' || !chrome.tabGroups) return;
  await chrome.tabGroups.update(groupId, { color });
};

export const setGroupCollapsed = async (groupId: number, collapsed: boolean): Promise<void> => {
  if (typeof chrome === 'undefined' || !chrome.tabGroups) return;
  await chrome.tabGroups.update(groupId, { collapsed });
};

export const closeGroup = async (groupId: number): Promise<void> => {
  if (typeof chrome === 'undefined' || !chrome.tabs) return;
  const tabs = await chrome.tabs.query({ groupId });
  const ids = tabs.map((t) => t.id).filter((id): id is number => id !== undefined);
  await closeTabs(ids);
};

/** Merges group B's tabs into group A, then group B disappears once empty. */
export const mergeGroups = async (targetGroupId: number, sourceGroupId: number): Promise<void> => {
  if (typeof chrome === 'undefined' || !chrome.tabs) return;
  const tabs = await chrome.tabs.query({ groupId: sourceGroupId });
  const ids = tabs.map((t) => t.id).filter((id): id is number => id !== undefined);
  if (ids.length > 0) {
    await chrome.tabs.group({ tabIds: ids as [number, ...number[]], groupId: targetGroupId });
  }
};
