import type { BackgroundMessage, BackgroundResponse } from './types';
import { definedTabIds } from './utils/arrays';
import { parseBackgroundMessage } from './utils/parse';
import { getSettings } from './utils/storage';
import { createTabGroup, groupManyBuckets, resolveGroupFor } from './utils/utils';
import { findExistingGroupByName } from './utils/tabActions';
import { undoLast } from './utils/history';

const GROUP_ALL_MENU_ID = 'array-group-all';
const GROUP_SITE_MENU_ID = 'array-group-this-site';
const PERIODIC_ALARM = 'array-periodic-grouping';

/** Groups every eligible tab in the tab's window, same logic as the popup's "Group All". */
const groupAllInWindow = async (windowId: number): Promise<void> => {
  const settings = await getSettings();
  const tabs = await chrome.tabs.query(settings.crossWindow ? {} : { windowId });

  const buckets: Record<string, number[]> = {};
  for (const tab of tabs) {
    if (tab.groupId !== -1 || tab.id === undefined) continue;
    const resolved = resolveGroupFor(tab, settings);
    if (!resolved) continue;
    buckets[resolved.name] = [...(buckets[resolved.name] ?? []), tab.id];
  }

  const eligible = Object.fromEntries(
    Object.entries(buckets).filter(([, tabIds]) => tabIds.length >= settings.minGroupSize),
  );
  await groupManyBuckets(eligible, settings);
};

/** Adds a single freshly-loaded tab to an existing same-name group, or starts a new group if enough match. */
const maybeAutoGroupTab = async (tab: chrome.tabs.Tab): Promise<void> => {
  if (tab.groupId !== -1 || tab.id === undefined) return;
  const settings = await getSettings();
  if (!settings.autoGroupEnabled && !settings.autoAppendEnabled) return;

  const resolved = resolveGroupFor(tab, settings);
  if (!resolved) return;

  if (settings.autoAppendEnabled) {
    const existing = await findExistingGroupByName(resolved.name, tab.windowId);
    if (existing) {
      await chrome.tabs.group({ tabIds: [tab.id], groupId: existing.id });
      return;
    }
  }

  if (!settings.autoGroupEnabled) return;

  const siblingTabs = await chrome.tabs.query({ windowId: tab.windowId });
  const matchingIds = definedTabIds(
    siblingTabs.filter((t) => t.groupId === -1 && resolveGroupFor(t, settings)?.name === resolved.name),
  );

  if (matchingIds.length >= settings.minGroupSize) {
    await createTabGroup(resolved.name, matchingIds, settings);
  }
};

const maybeNudgeThreshold = async (windowId: number): Promise<void> => {
  const settings = await getSettings();
  if (!settings.tabThresholdNudge) return;

  const tabs = await chrome.tabs.query({ windowId });
  const ungrouped = tabs.filter((t) => t.groupId === -1).length;
  if (ungrouped >= settings.tabThresholdNudge) {
    await chrome.action.setBadgeText({ text: String(ungrouped) });
    await chrome.action.setBadgeBackgroundColor({ color: '#d97706' });
  } else {
    await chrome.action.setBadgeText({ text: '' });
  }
};

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') return;
  void maybeAutoGroupTab(tab);
  void maybeNudgeThreshold(tab.windowId);
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: GROUP_ALL_MENU_ID,
    title: 'Array: Group all tabs in this window',
    contexts: ['action'],
  });
  chrome.contextMenus.create({
    id: GROUP_SITE_MENU_ID,
    title: 'Array: Group tabs from this site',
    contexts: ['page'],
  });
});

const handleContextMenuClick = async (info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab): Promise<void> => {
  if (info.menuItemId === GROUP_ALL_MENU_ID && tab?.windowId !== undefined) {
    await groupAllInWindow(tab.windowId);
  }
  if (info.menuItemId === GROUP_SITE_MENU_ID && tab) {
    await maybeAutoGroupTab({ ...tab, groupId: -1 });
  }
};

chrome.contextMenus.onClicked.addListener((info, tab) => {
  void handleContextMenuClick(info, tab);
});

const handleCommand = async (command: string): Promise<void> => {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (command === 'group-all' && activeTab?.windowId !== undefined) {
    await groupAllInWindow(activeTab.windowId);
  }
  if (command === 'undo-last') {
    await undoLast();
  }
};

chrome.commands.onCommand.addListener((command) => {
  void handleCommand(command);
});

const syncPeriodicAlarm = async (): Promise<void> => {
  const settings = await getSettings();
  await chrome.alarms.clear(PERIODIC_ALARM);
  if (settings.periodicGroupingMinutes && settings.periodicGroupingMinutes > 0) {
    await chrome.alarms.create(PERIODIC_ALARM, { periodInMinutes: settings.periodicGroupingMinutes });
  }
};

const regroupAllWindows = async (): Promise<void> => {
  const windows = await chrome.windows.getAll();
  for (const win of windows) {
    if (win.id !== undefined) await groupAllInWindow(win.id);
  }
};

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === PERIODIC_ALARM) void regroupAllWindows();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'sync' && changes.array_settings) {
    void syncPeriodicAlarm();
  }
});

void syncPeriodicAlarm();

const handleMessage = async (
  message: BackgroundMessage | null,
  sender: chrome.runtime.MessageSender,
): Promise<BackgroundResponse> => {
  if (!message) return { ok: false, error: 'Unknown message type' };
  try {
    switch (message.type) {
      case 'GROUP_ALL': {
        const windowId = sender.tab?.windowId ?? (await chrome.windows.getCurrent()).id;
        if (windowId !== undefined) await groupAllInWindow(windowId);
        return { ok: true };
      }
      case 'UNDO_LAST':
        await undoLast();
        return { ok: true };
      case 'SETTINGS_UPDATED':
        await syncPeriodicAlarm();
        return { ok: true };
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
};

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  void handleMessage(parseBackgroundMessage(message), sender).then(sendResponse);
  return true;
});
