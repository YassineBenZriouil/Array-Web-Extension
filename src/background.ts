import type { BackgroundMessage, BackgroundResponse, Settings } from './types';
import { definedTabIds } from './utils/arrays';
import { parseBackgroundMessage } from './utils/parse';
import { SETTINGS_KEY, getSettings } from './utils/storage';
import { createTabGroup, groupManyBucketsDetailed, groupTabsByOrigin, isAutoGroupableTab, resolveGroupFor } from './utils/utils';
import { findExistingGroupByName } from './utils/tabActions';
import { clearHistory, undoLast } from './utils/history';
import { LOCKS, withLock } from './utils/lock';

/*
 * MV3 service worker. Chrome kills it after ~30s idle and restarts it on the next event,
 * so: every listener is registered synchronously at top level (below), and nothing here
 * relies on in-memory state surviving a restart — the only in-memory state is the
 * short-lived auto-group debounce queue, which is safe to lose.
 */

const GROUP_ALL_MENU_ID = 'array-group-all';
const GROUP_SITE_MENU_ID = 'array-group-this-site';
const PERIODIC_ALARM = 'array-periodic-grouping';
const AUTO_GROUP_DEBOUNCE_MS = 400;

/** Runs a promise-returning task from a listener, logging (not swallowing) any failure. */
const run = (label: string, task: () => Promise<unknown>): void => {
  task().catch((e: unknown) => {
    console.error(`Array background: ${label} failed`, e);
  });
};

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Tab groups only exist in normal windows; popup/app/devtools windows reject them. */
const isNormalWindow = async (windowId: number): Promise<chrome.windows.Window | null> => {
  const win = await chrome.windows.get(windowId).catch(() => null);
  return win?.type === 'normal' ? win : null;
};

const lastFocusedNormalWindowId = async (): Promise<number | undefined> => {
  const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
  return win?.id;
};

/** Tabs a "group all" in `windowId` may consider: that window, or every normal window of the same incognito state. */
const candidateTabs = async (win: chrome.windows.Window, settings: Settings): Promise<chrome.tabs.Tab[]> => {
  if (!settings.crossWindow) return await chrome.tabs.query({ windowId: win.id });
  const tabs = await chrome.tabs.query({ windowType: 'normal' });
  return tabs.filter((t) => t.incognito === win.incognito);
};

/**
 * Groups every eligible tab in the window, same logic as the popup's "Group All".
 * `webOnly` (used by the unattended periodic run) additionally skips non-web pages.
 */
const groupAllInWindow = async (windowId: number, webOnly = false): Promise<void> => {
  const win = await isNormalWindow(windowId);
  if (win?.id === undefined) return;
  const settings = await getSettings();
  const tabs = (await candidateTabs(win, settings)).filter((t) => !webOnly || isAutoGroupableTab(t));
  const buckets = Object.fromEntries(
    Object.entries(groupTabsByOrigin(tabs, settings)).map(([name, bucket]) => [name, definedTabIds(bucket)]),
  );
  const { errors } = await groupManyBucketsDetailed(buckets, settings, win.id);
  // Successful buckets are already grouped and undoable; still surface the failures.
  if (errors.length > 0) throw new Error(`Some groups could not be created: ${errors.join('; ')}`);
};

/** Context-menu "group this site": groups every ungrouped tab of the clicked tab's site, regardless of the auto toggles. */
const groupSiteOfTab = async (tab: chrome.tabs.Tab): Promise<void> => {
  if (tab.pinned || !(await isNormalWindow(tab.windowId))) return;
  const settings = await getSettings();
  const resolved = resolveGroupFor(tab, settings);
  if (!resolved) return;
  const siblings = await chrome.tabs.query({ windowId: tab.windowId });
  const ids = definedTabIds(
    siblings.filter((t) => !t.pinned && t.groupId === -1 && resolveGroupFor(t, settings)?.name === resolved.name),
  );
  await createTabGroup(resolved.name, ids, settings, tab.windowId);
};

/** Auto-append / auto-group one freshly loaded tab, using a fresh snapshot of its window. */
const autoGroupTab = async (tabId: number, windowId: number, settings: Settings): Promise<void> => {
  const windowTabs = await chrome.tabs.query({ windowId });
  const tab = windowTabs.find((t) => t.id === tabId);
  // Closed, moved to another window, grouped meanwhile, pinned or not a web page: leave it.
  if (tab?.groupId !== -1 || !isAutoGroupableTab(tab)) return;

  const resolved = resolveGroupFor(tab, settings);
  if (!resolved) return;

  if (settings.autoAppendEnabled) {
    const appended = await withLock(LOCKS.tabGroups, async () => {
      const existing = await findExistingGroupByName(resolved.name, windowId);
      if (!existing) return false;
      await chrome.tabs.group({ tabIds: [tab.id], groupId: existing.id });
      return true;
    });
    if (appended) return;
  }

  if (!settings.autoGroupEnabled) return;

  const matchingIds = definedTabIds(
    windowTabs.filter(
      (t) => t.groupId === -1 && isAutoGroupableTab(t) && resolveGroupFor(t, settings)?.name === resolved.name,
    ),
  );
  if (matchingIds.length >= settings.minGroupSize) {
    await createTabGroup(resolved.name, matchingIds, settings, windowId);
  }
};

const maybeNudgeThreshold = async (windowId: number, settings: Settings): Promise<void> => {
  if (!settings.tabThresholdNudge) {
    await chrome.action.setBadgeText({ text: '' });
    return;
  }
  const tabs = await chrome.tabs.query({ windowId });
  const ungrouped = tabs.filter((t) => t.groupId === -1).length;
  if (ungrouped >= settings.tabThresholdNudge) {
    await chrome.action.setBadgeText({ text: String(ungrouped) });
    await chrome.action.setBadgeBackgroundColor({ color: '#d97706' });
  } else {
    await chrome.action.setBadgeText({ text: '' });
  }
};

/*
 * Auto-group queue. onUpdated fires several times per tab (and for many tabs at once
 * during a session restore), so tab ids are collected per window, debounced, and each
 * window's batch is processed strictly one after another. Without this, two tabs of the
 * same site loading together both see "no group yet" and create duplicate groups.
 */
const pendingTabs = new Map<number, Set<number>>();
const flushTimers = new Map<number, ReturnType<typeof setTimeout>>();
const windowQueues = new Map<number, Promise<void>>();

const processWindowBatch = async (windowId: number, tabIds: number[]): Promise<void> => {
  const settings = await getSettings();
  if ((settings.autoGroupEnabled || settings.autoAppendEnabled) && (await isNormalWindow(windowId))) {
    for (const tabId of tabIds) {
      try {
        await autoGroupTab(tabId, windowId, settings);
      } catch (e) {
        console.error('Array background: auto-group failed for tab', tabId, e);
      }
    }
  }
  await maybeNudgeThreshold(windowId, settings);
};

const flushWindow = (windowId: number): void => {
  flushTimers.delete(windowId);
  const tabIds = [...(pendingTabs.get(windowId) ?? [])];
  pendingTabs.delete(windowId);

  const previous = windowQueues.get(windowId) ?? Promise.resolve();
  const next = previous
    .then(() => processWindowBatch(windowId, tabIds))
    .catch((e: unknown) => {
      console.error('Array background: auto-group batch failed', e);
    });
  windowQueues.set(windowId, next);
  void next.then(() => {
    if (windowQueues.get(windowId) === next) windowQueues.delete(windowId);
  });
};

const scheduleWindow = (windowId: number, tabId?: number): void => {
  const pending = pendingTabs.get(windowId) ?? new Set<number>();
  if (tabId !== undefined) pending.add(tabId);
  pendingTabs.set(windowId, pending);
  clearTimeout(flushTimers.get(windowId));
  flushTimers.set(
    windowId,
    setTimeout(() => {
      flushWindow(windowId);
    }, AUTO_GROUP_DEBOUNCE_MS),
  );
};

/* ---------------------------------------------------------------- context menus */

const contextMenuCall = (call: (done: () => void) => void): Promise<void> =>
  new Promise((resolve, reject) => {
    call(() => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message ?? 'contextMenus error'));
      else resolve();
    });
  });

/** Idempotent: clears first, so re-running on update/startup never hits "duplicate id". */
const setupContextMenus = (): Promise<void> =>
  // onInstalled and onStartup can both fire (e.g. on a browser update); serialise them.
  withLock(LOCKS.contextMenus, async () => {
    await contextMenuCall((done) => {
      chrome.contextMenus.removeAll(done);
    });
    await contextMenuCall((done) => {
      chrome.contextMenus.create(
        { id: GROUP_ALL_MENU_ID, title: 'Array: Group all tabs in this window', contexts: ['action'] },
        done,
      );
    });
    await contextMenuCall((done) => {
      chrome.contextMenus.create(
        {
          id: GROUP_SITE_MENU_ID,
          title: 'Array: Group tabs from this site',
          contexts: ['page'],
          documentUrlPatterns: ['http://*/*', 'https://*/*'],
        },
        done,
      );
    });
  });

/* ---------------------------------------------------------------- periodic alarm */

/**
 * Brings the periodic alarm in line with settings. Only touches the alarm when it is
 * missing or its period changed: blindly clearing and recreating on every worker start
 * (which happens on almost any event) keeps pushing the next run back, so a long period
 * could never fire. Serialised so concurrent triggers can't interleave clear/create.
 */
const syncPeriodicAlarm = async (): Promise<void> => {
  await withLock(LOCKS.alarms, async () => {
    const settings = await getSettings();
    const minutes = settings.periodicGroupingMinutes;
    const existing = await chrome.alarms.get(PERIODIC_ALARM);
    if (!minutes || minutes <= 0) {
      if (existing) await chrome.alarms.clear(PERIODIC_ALARM);
      return;
    }
    if (existing?.periodInMinutes === minutes) return;
    await chrome.alarms.clear(PERIODIC_ALARM);
    await chrome.alarms.create(PERIODIC_ALARM, { delayInMinutes: minutes, periodInMinutes: minutes });
  });
};

const regroupAllWindows = async (): Promise<void> => {
  const windows = await chrome.windows.getAll({ windowTypes: ['normal'] });
  for (const win of windows) {
    if (win.id === undefined) continue;
    try {
      await groupAllInWindow(win.id, true);
    } catch (e) {
      console.error('Array background: periodic grouping failed for window', win.id, e);
    }
  }
};

/* ---------------------------------------------------------------- handlers */

const handleContextMenuClick = async (info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab): Promise<void> => {
  if (info.menuItemId === GROUP_ALL_MENU_ID) {
    const windowId = tab?.windowId ?? (await lastFocusedNormalWindowId());
    if (windowId !== undefined) await groupAllInWindow(windowId);
  }
  if (info.menuItemId === GROUP_SITE_MENU_ID && tab) {
    await groupSiteOfTab(tab);
  }
};

const handleCommand = async (command: string, tab?: chrome.tabs.Tab): Promise<void> => {
  if (command === 'group-all') {
    const windowId = tab?.windowId ?? (await lastFocusedNormalWindowId());
    if (windowId !== undefined) await groupAllInWindow(windowId);
  }
  if (command === 'undo-last') {
    await undoLast();
  }
};

const handleMessage = async (
  message: BackgroundMessage,
  sender: chrome.runtime.MessageSender,
): Promise<BackgroundResponse> => {
  try {
    switch (message.type) {
      case 'GROUP_ALL': {
        const windowId = sender.tab?.windowId ?? (await lastFocusedNormalWindowId());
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
    return { ok: false, error: errorMessage(e) };
  }
};

/* ---------------------------------------------------------------- listeners (top level, synchronous) */

chrome.runtime.onInstalled.addListener(() => {
  run('context menu setup', setupContextMenus);
  run('alarm sync', syncPeriodicAlarm);
});

chrome.runtime.onStartup.addListener(() => {
  // Tab ids are not stable across browser restarts, so old undo/redo entries would
  // point at unrelated tabs.
  run('history reset', clearHistory);
  run('context menu setup', setupContextMenus);
  run('alarm sync', syncPeriodicAlarm);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') return;
  scheduleWindow(tab.windowId, tabId);
});

chrome.tabs.onRemoved.addListener((_tabId, removeInfo) => {
  if (removeInfo.isWindowClosing) return;
  scheduleWindow(removeInfo.windowId);
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  run('context menu action', () => handleContextMenuClick(info, tab));
});

chrome.commands.onCommand.addListener((command, tab) => {
  run(`command ${command}`, () => handleCommand(command, tab));
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === PERIODIC_ALARM) run('periodic grouping', regroupAllWindows);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'sync' && SETTINGS_KEY in changes) {
    run('alarm sync', syncPeriodicAlarm);
  }
});

chrome.runtime.onMessage.addListener((raw: unknown, sender, sendResponse) => {
  const message = parseBackgroundMessage(raw);
  if (!message) {
    sendResponse({ ok: false, error: 'Unknown message type' } satisfies BackgroundResponse);
    return false;
  }
  void handleMessage(message, sender).then(sendResponse);
  return true; // keep the channel open for the async response
});

// Cheap and idempotent: re-checks the alarm on every worker start in case it was lost.
run('alarm sync', syncPeriodicAlarm);
