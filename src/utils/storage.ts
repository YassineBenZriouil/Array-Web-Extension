import type { ActivityLogEntry, HistoryState, SavedSession, Settings, Stats } from '../types';
import { DEFAULT_SETTINGS, DEFAULT_STATS } from '../types';
import {
  isRecord,
  parseActivityLog,
  parseHistoryState,
  parseSessions,
  parseSettings,
  parseStats,
} from './parse';
import { hasChromeApi } from './chromeApi';

export type { ActivityLogEntry, HistoryState } from '../types';

const SETTINGS_KEY = 'array_settings';
const HISTORY_KEY = 'array_history';
const SESSIONS_KEY = 'array_sessions';
const STATS_KEY = 'array_stats';
const ACTIVITY_LOG_KEY = 'array_activity_log';

const hasChromeStorage = (): boolean => hasChromeApi('storage');

export const getSettings = async (): Promise<Settings> => {
  if (!hasChromeStorage()) return DEFAULT_SETTINGS;
  const result = await chrome.storage.sync.get(SETTINGS_KEY);
  return parseSettings(result[SETTINGS_KEY]);
};

export const saveSettings = async (settings: Settings): Promise<void> => {
  if (!hasChromeStorage()) return;
  await chrome.storage.sync.set({ [SETTINGS_KEY]: settings });
};

export const onSettingsChanged = (callback: (settings: Settings) => void): (() => void) => {
  if (!hasChromeStorage()) return () => undefined;
  const listener = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
    const change = changes[SETTINGS_KEY];
    if (areaName === 'sync' && change) {
      callback(parseSettings(change.newValue));
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => {
    chrome.storage.onChanged.removeListener(listener);
  };
};

const EMPTY_HISTORY: HistoryState = { undoStack: [], redoStack: [] };

export const getHistoryState = async (): Promise<HistoryState> => {
  if (!hasChromeStorage()) return EMPTY_HISTORY;
  const result = await chrome.storage.local.get(HISTORY_KEY);
  return parseHistoryState(result[HISTORY_KEY]);
};

export const saveHistoryState = async (state: HistoryState): Promise<void> => {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [HISTORY_KEY]: state });
};

export const getSessions = async (): Promise<SavedSession[]> => {
  if (!hasChromeStorage()) return [];
  const result = await chrome.storage.local.get(SESSIONS_KEY);
  return parseSessions(result[SESSIONS_KEY]);
};

export const saveSessions = async (sessions: SavedSession[]): Promise<void> => {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [SESSIONS_KEY]: sessions });
};

export const getStats = async (): Promise<Stats> => {
  if (!hasChromeStorage()) return DEFAULT_STATS;
  const result = await chrome.storage.local.get(STATS_KEY);
  return parseStats(result[STATS_KEY]);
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

export const getActivityLog = async (): Promise<ActivityLogEntry[]> => {
  if (!hasChromeStorage()) return [];
  const result = await chrome.storage.local.get(ACTIVITY_LOG_KEY);
  return parseActivityLog(result[ACTIVITY_LOG_KEY]);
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
  const parsed: unknown = JSON.parse(json);
  if (!isRecord(parsed)) throw new Error('Not an Array backup file');
  if (parsed.settings !== undefined) await saveSettings(parseSettings(parsed.settings));
  if (parsed.sessions !== undefined) await saveSessions(parseSessions(parsed.sessions));
  if (parsed.stats !== undefined) await saveStats(parseStats(parsed.stats));
};
