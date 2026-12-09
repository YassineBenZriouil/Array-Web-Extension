import type { SavedSession, SessionTab } from '../types';
import { updateSessions } from './storage';
import { nonEmpty } from './arrays';
import { hasChromeApi } from './chromeApi';

/** A tab's URL, falling back to the one it is still navigating to (tabs mid-load have no `url` yet). */
const urlOf = (tab: chrome.tabs.Tab): string | undefined => tab.url || tab.pendingUrl || undefined;

/** Pure: turns live tabs + their groups into the tabs of a saved session. */
export const toSessionTabs = (
  tabs: readonly chrome.tabs.Tab[],
  groups: ReadonlyMap<number, Pick<chrome.tabGroups.TabGroup, 'title' | 'color'>>,
): SessionTab[] =>
  tabs.flatMap((t) => {
    const url = urlOf(t);
    if (!url) return [];
    const group = t.groupId === -1 ? undefined : groups.get(t.groupId);
    return [
      {
        url,
        title: t.title,
        // Untitled groups are kept (as ""), so restore still regroups them.
        groupName: group ? (group.title ?? '') : undefined,
        groupColor: group?.color,
      },
    ];
  });

export const captureCurrentSession = async (name: string, id: string): Promise<SavedSession> => {
  const tabs = hasChromeApi('tabs') ? await chrome.tabs.query({ currentWindow: true }) : [];
  const groups = new Map<number, chrome.tabGroups.TabGroup>();
  if (hasChromeApi('tabGroups')) {
    const groupIds = [...new Set(tabs.map((t) => t.groupId).filter((g) => g !== -1))];
    await Promise.all(
      groupIds.map(async (groupId) => {
        // A group can vanish between the query and this lookup; just save its tabs ungrouped.
        const group = await chrome.tabGroups.get(groupId).catch(() => null);
        if (group) groups.set(groupId, group);
      }),
    );
  }

  const session: SavedSession = { id, name, createdAt: Date.now(), tabs: toSessionTabs(tabs, groups) };
  await updateSessions((sessions) => [session, ...sessions.filter((s) => s.id !== id)]);
  return session;
};

export const deleteSession = async (id: string): Promise<void> => {
  await updateSessions((sessions) => sessions.filter((s) => s.id !== id));
};

/**
 * Groups restored tab ids by their saved group name, keeping index alignment with
 * `session.tabs` (an undefined id — a tab that failed to open — is skipped).
 * Pure, so it can be unit-tested.
 */
export const planRestoreGroups = (
  sessionTabs: readonly SessionTab[],
  createdTabIds: readonly (number | undefined)[],
): Map<string, { tabIds: number[]; color: SessionTab['groupColor'] }> => {
  const byGroup = new Map<string, { tabIds: number[]; color: SessionTab['groupColor'] }>();
  sessionTabs.forEach((tab, idx) => {
    if (tab.groupName === undefined) return;
    const tabId = createdTabIds[idx];
    // Colour comes from any saved tab of the group, even one that failed to reopen.
    const entry = byGroup.get(tab.groupName) ?? { tabIds: [], color: tab.groupColor };
    entry.color ??= tab.groupColor;
    if (tabId !== undefined) entry.tabIds.push(tabId);
    byGroup.set(tab.groupName, entry);
  });
  for (const [name, entry] of byGroup) if (entry.tabIds.length === 0) byGroup.delete(name);
  return byGroup;
};

export interface RestoreResult {
  windowId: number | undefined;
  opened: number;
  /** URLs Chrome refused to open (e.g. file: or privileged chrome:// pages). */
  failed: string[];
}

/**
 * Reopens a saved session's tabs in a new window, recreating its groups. One URL that
 * can't be opened no longer aborts the whole restore: it is skipped and reported.
 */
export const restoreSessionDetailed = async (session: SavedSession): Promise<RestoreResult> => {
  const empty: RestoreResult = { windowId: undefined, opened: 0, failed: [] };
  if (!hasChromeApi('windows', 'tabs', 'tabGroups')) return empty;

  const [first, ...rest] = session.tabs;
  if (!first) return empty;

  const failed: string[] = [];
  // Kept index-aligned with session.tabs (undefined where a tab didn't open), so a
  // missing id can't shift every later tab into the wrong group.
  const createdTabIds: (number | undefined)[] = [];

  let win = await chrome.windows.create({ url: first.url, focused: true }).catch(() => undefined);
  let placeholderTabId: number | undefined;
  if (win) {
    createdTabIds.push(win.tabs?.[0]?.id);
  } else {
    // The first URL was refused; open a blank window so the rest can still be restored.
    failed.push(first.url);
    createdTabIds.push(undefined);
    win = await chrome.windows.create({ focused: true });
    placeholderTabId = win?.tabs?.[0]?.id;
  }
  const windowId = win?.id;
  if (windowId === undefined) return { ...empty, failed: session.tabs.map((t) => t.url) };

  for (const tab of rest) {
    try {
      const created = await chrome.tabs.create({ url: tab.url, windowId, active: false });
      createdTabIds.push(created.id);
    } catch {
      failed.push(tab.url);
      createdTabIds.push(undefined);
    }
  }

  const opened = createdTabIds.filter((id) => id !== undefined).length;
  if (placeholderTabId !== undefined && opened > 0) {
    await chrome.tabs.remove(placeholderTabId).catch(() => undefined);
  }

  for (const [groupName, { tabIds: groupTabIds, color }] of planRestoreGroups(session.tabs, createdTabIds)) {
    const tabIds = nonEmpty(groupTabIds);
    if (!tabIds) continue;
    try {
      const groupId = await chrome.tabs.group({ tabIds, createProperties: { windowId } });
      await chrome.tabGroups.update(groupId, { title: groupName, ...(color ? { color } : {}) });
    } catch (e) {
      console.error('Array: failed to recreate group', groupName, e);
    }
  }

  return { windowId, opened, failed };
};

/** Backward-compatible form of `restoreSessionDetailed`. */
export const restoreSession = async (session: SavedSession): Promise<void> => {
  const { failed } = await restoreSessionDetailed(session);
  if (failed.length > 0) console.warn('Array: some session tabs could not be reopened', failed);
};
