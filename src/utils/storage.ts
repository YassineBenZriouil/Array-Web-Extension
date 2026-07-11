import { DEFAULT_SETTINGS, DEFAULT_STATS, type SavedSession, type Settings, type Stats } from '../types';

const SETTINGS_KEY = 'array_settings';
const HISTORY_KEY = 'array_history';
const SESSIONS_KEY = 'array_sessions';
const STATS_KEY = 'array_stats';
const ACTIVITY_LOG_KEY = 'array_activity_log';

const hasChromeStorage = () => typeof chrome !== 'undefined' && !!chrome.storage;

export const getSettings = async (): Promise<Settings> => {
  if (!hasChromeStorage()) return DEFAULT_SETTINGS;
  const result = await chrome.storage.sync.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(result[SETTINGS_KEY] as Partial<Settings> | undefined) };
};

export const saveSettings = async (settings: Settings): Promise<void> => {
  if (!hasChromeStorage()) return;
  await chrome.storage.sync.set({ [SETTINGS_KEY]: settings });
};

export const onSettingsChanged = (callback: (settings: Settings) => void): (() => void) => {
  if (!hasChromeStorage()) return () => {};
  const listener = (changes: { [key: string]: chrome.storage.StorageChange }, areaName: string) => {
    if (areaName === 'sync' && changes[SETTINGS_KEY]) {
      callback({ ...DEFAULT_SETTINGS, ...(changes[SETTINGS_KEY].newValue as Partial<Settings> | undefined) });
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
};

export interface HistoryState {
  undoStack: import('../types').HistoryAction[];
  redoStack: import('../types').HistoryAction[];
}

const EMPTY_HISTORY: HistoryState = { undoStack: [], redoStack: [] };

export const getHistoryState = async (): Promise<HistoryState> => {
  if (!hasChromeStorage()) return EMPTY_HISTORY;
  const result = await chrome.storage.local.get(HISTORY_KEY);
  return (result[HISTORY_KEY] as HistoryState | undefined) ?? EMPTY_HISTORY;
};

export const saveHistoryState = async (state: HistoryState): Promise<void> => {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [HISTORY_KEY]: state });
};

export const getSessions = async (): Promise<SavedSession[]> => {
  if (!hasChromeStorage()) return [];
  const result = await chrome.storage.local.get(SESSIONS_KEY);
  return (result[SESSIONS_KEY] as SavedSession[] | undefined) ?? [];
};

export const saveSessions = async (sessions: SavedSession[]): Promise<void> => {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [SESSIONS_KEY]: sessions });
};

export const getStats = async (): Promise<Stats> => {
  if (!hasChromeStorage()) return DEFAULT_STATS;
  const result = await chrome.storage.local.get(STATS_KEY);
  return { ...DEFAULT_STATS, ...(result[STATS_KEY] as Partial<Stats> | undefined) };
};

export const saveStats = async (stats: Stats): Promise<void> => {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [STATS_KEY]: stats });
};

export const bumpStats = async (delta: Partial<Stats>): Promise<Stats> => {
  const current = await getStats();
  const next: Stats = {
    tabsGrouped: current.tabsGrouped + (delta.tabsGrouped ?? 0),
    groupsCreated: current.groupsCreated + (delta.groupsCreated ?? 0),
    duplicatesClosed: current.duplicatesClosed + (delta.duplicatesClosed ?? 0),
  };
  await saveStats(next);
  return next;
};

export interface ActivityLogEntry {
  id: string;
  timestamp: number;
  message: string;
}

export const getActivityLog = async (): Promise<ActivityLogEntry[]> => {
  if (!hasChromeStorage()) return [];
  const result = await chrome.storage.local.get(ACTIVITY_LOG_KEY);
  return (result[ACTIVITY_LOG_KEY] as ActivityLogEntry[] | undefined) ?? [];
};

const MAX_LOG_ENTRIES = 50;

export const appendActivityLog = async (message: string, id: string): Promise<void> => {
  if (!hasChromeStorage()) return;
  const log = await getActivityLog();
  const next = [{ id, timestamp: Date.now(), message }, ...log].slice(0, MAX_LOG_ENTRIES);
  await chrome.storage.local.set({ [ACTIVITY_LOG_KEY]: next });
};

export const exportAllData = async (): Promise<string> => {
  const [settings, sessions, stats] = await Promise.all([getSettings(), getSessions(), getStats()]);
  return JSON.stringify({ version: 1, settings, sessions, stats }, null, 2);
};

export const importAllData = async (json: string): Promise<void> => {
  const parsed = JSON.parse(json) as { settings?: Settings; sessions?: SavedSession[]; stats?: Stats };
  if (parsed.settings) await saveSettings({ ...DEFAULT_SETTINGS, ...parsed.settings });
  if (parsed.sessions) await saveSessions(parsed.sessions);
  if (parsed.stats) await saveStats({ ...DEFAULT_STATS, ...parsed.stats });
};
