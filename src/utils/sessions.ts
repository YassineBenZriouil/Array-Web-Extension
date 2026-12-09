import type { SavedSession, SessionTab } from '../types';
import { getSessions, saveSessions } from './storage';

export const captureCurrentSession = async (name: string, id: string): Promise<SavedSession> => {
  const tabs = typeof chrome !== 'undefined' && chrome.tabs ? await chrome.tabs.query({ currentWindow: true }) : [];
  const groupCache = new Map<number, chrome.tabGroups.TabGroup>();

  const sessionTabs: SessionTab[] = await Promise.all(
    tabs
      .filter((t): t is chrome.tabs.Tab & { url: string } => !!t.url)
      .map(async (t) => {
        let groupName: string | undefined;
        let groupColor: SessionTab['groupColor'];
        if (t.groupId !== -1 && typeof chrome !== 'undefined' && chrome.tabGroups) {
          let group = groupCache.get(t.groupId);
          if (!group) {
            group = await chrome.tabGroups.get(t.groupId);
            groupCache.set(t.groupId, group);
          }
          groupName = group.title;
          groupColor = group.color as SessionTab['groupColor'];
        }
        return { url: t.url, title: t.title, groupName, groupColor };
      }),
  );

  const session: SavedSession = { id, name, createdAt: Date.now(), tabs: sessionTabs };
  const sessions = await getSessions();
  await saveSessions([session, ...sessions]);
  return session;
};

export const deleteSession = async (id: string): Promise<void> => {
  const sessions = await getSessions();
  await saveSessions(sessions.filter((s) => s.id !== id));
};

/** Reopens a saved session's tabs in a new window, recreating its groups. */
export const restoreSession = async (session: SavedSession): Promise<void> => {
  if (typeof chrome === 'undefined' || !chrome.windows || !chrome.tabs) return;

  const [first, ...rest] = session.tabs;
  if (!first) return;

  const win = await chrome.windows.create({ url: first.url, focused: true });
  if (!win) return;
  const windowId = win.id;
  const createdTabIds: number[] = win.tabs?.[0]?.id ? [win.tabs[0].id] : [];

  for (const tab of rest) {
    const created = await chrome.tabs.create({ url: tab.url, windowId });
    if (created.id !== undefined) createdTabIds.push(created.id);
  }

  const byGroup = new Map<string, number[]>();
  session.tabs.forEach((tab, idx) => {
    if (!tab.groupName) return;
    const tabId = createdTabIds[idx];
    if (tabId === undefined) return;
    byGroup.set(tab.groupName, [...(byGroup.get(tab.groupName) ?? []), tabId]);
  });

  for (const [groupName, tabIds] of byGroup) {
    const groupId = await chrome.tabs.group({ tabIds: tabIds as [number, ...number[]] });
    const color = session.tabs.find((t) => t.groupName === groupName)?.groupColor;
    await chrome.tabGroups.update(groupId, { title: groupName, ...(color ? { color } : {}) });
  }
};
