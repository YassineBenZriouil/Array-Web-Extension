import type { BackgroundMessage, BackgroundResponse } from './types';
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
  if (tab.groupId !== -1 || tab.id === undefined || tab.windowId === undefined) return;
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
  const matchingIds = siblingTabs
    .filter((t) => t.groupId === -1 && t.id !== undefined && resolveGroupFor(t, settings)?.name === resolved.name)
    .map((t) => t.id as number);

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
  if (tab.windowId !== undefined) void maybeNudgeThreshold(tab.windowId);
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

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === GROUP_ALL_MENU_ID && tab?.windowId !== undefined) {
    await groupAllInWindow(tab.windowId);
  }
  if (info.menuItemId === GROUP_SITE_MENU_ID && tab) {
    await maybeAutoGroupTab({ ...tab, groupId: -1 });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (command === 'group-all' && activeTab?.windowId !== undefined) {
    await groupAllInWindow(activeTab.windowId);
  }
  if (command === 'undo-last') {
    await undoLast();
  }
});

const syncPeriodicAlarm = async (): Promise<void> => {
  const settings = await getSettings();
  await chrome.alarms.clear(PERIODIC_ALARM);
  if (settings.periodicGroupingMinutes && settings.periodicGroupingMinutes > 0) {
    chrome.alarms.create(PERIODIC_ALARM, { periodInMinutes: settings.periodicGroupingMinutes });
  }
};

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== PERIODIC_ALARM) return;
  const windows = await chrome.windows.getAll();
  for (const win of windows) {
    if (win.id !== undefined) await groupAllInWindow(win.id);
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'sync' && changes.array_settings) {
    void syncPeriodicAlarm();
  }
});

void syncPeriodicAlarm();

chrome.runtime.onMessage.addListener((message: BackgroundMessage, sender, sendResponse) => {
  (async (): Promise<BackgroundResponse> => {
    try {
      if (message.type === 'GROUP_ALL') {
        const windowId = sender.tab?.windowId ?? (await chrome.windows.getCurrent()).id;
        if (windowId !== undefined) await groupAllInWindow(windowId);
        return { ok: true };
      }
      if (message.type === 'UNDO_LAST') {
        await undoLast();
        return { ok: true };
      }
      if (message.type === 'SETTINGS_UPDATED') {
        await syncPeriodicAlarm();
        return { ok: true };
      }
      return { ok: false, error: 'Unknown message type' };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  })().then(sendResponse);
  return true;
});
