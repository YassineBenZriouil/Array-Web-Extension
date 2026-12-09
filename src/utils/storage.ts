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
import { LOCKS, withLock } from './lock';

export type { ActivityLogEntry, HistoryState } from '../types';

/** chrome.storage.sync key holding the Settings object (exported for storage.onChanged listeners). */
export const SETTINGS_KEY = 'array_settings';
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

/** chrome.storage.sync's per-item cap (8 KB), counted as key + JSON-serialised value in UTF-8 bytes. */
export const SYNC_QUOTA_BYTES_PER_ITEM = 8192;

const syncItemLimit = (): number =>
  hasChromeStorage() && 'sync' in chrome.storage && typeof chrome.storage.sync.QUOTA_BYTES_PER_ITEM === 'number'
    ? chrome.storage.sync.QUOTA_BYTES_PER_ITEM
    : SYNC_QUOTA_BYTES_PER_ITEM;

/** Bytes the settings object occupies in chrome.storage.sync, the way Chrome counts it. */
export const settingsSizeBytes = (settings: Settings): number =>
  new TextEncoder().encode(SETTINGS_KEY + JSON.stringify(settings)).length;

/** Thrown instead of letting chrome.storage.sync reject with an opaque quota message. */
export class StorageQuotaError extends Error {
  readonly bytes: number;
  readonly limit: number;
  constructor(bytes: number, limit: number) {
    super(
      `Settings are too large to sync (${String(bytes)} of ${String(limit)} bytes). ` +
        'Remove some rules or blocklist entries and try again.',
    );
    this.name = 'StorageQuotaError';
    this.bytes = bytes;
    this.limit = limit;
  }
}

/** Returns a user-facing error when the settings would exceed the sync per-item quota, else null. */
export const validateSettingsSize = (settings: Settings): string | null => {
  const bytes = settingsSizeBytes(settings);
  const limit = syncItemLimit();
  return bytes > limit ? new StorageQuotaError(bytes, limit).message : null;
};

/** Persists settings. Rejects with `StorageQuotaError` (nothing written) when they would not fit. */
export const saveSettings = async (settings: Settings): Promise<void> => {
  const bytes = settingsSizeBytes(settings);
  const limit = syncItemLimit();
  if (bytes > limit) throw new StorageQuotaError(bytes, limit);
  if (!hasChromeStorage()) return;
  await chrome.storage.sync.set({ [SETTINGS_KEY]: settings });
};

export type SaveResult = { ok: true } | { ok: false; error: string };

/** Non-throwing `saveSettings` for UI code: reports quota and storage errors as a message. */
export const trySaveSettings = async (settings: Settings): Promise<SaveResult> => {
  try {
    await saveSettings(settings);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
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

/** Atomic read-modify-write of the undo/redo stacks (serialised across popup, options and worker). */
export const updateHistoryState = async <T>(
  update: (state: HistoryState) => Promise<{ state: HistoryState; result: T }>,
): Promise<T> =>
  withLock(LOCKS.history, async () => {
    const { state, result } = await update(await getHistoryState());
    await saveHistoryState(state);
    return result;
  });

export const getSessions = async (): Promise<SavedSession[]> => {
  if (!hasChromeStorage()) return [];
  const result = await chrome.storage.local.get(SESSIONS_KEY);
  return parseSessions(result[SESSIONS_KEY]);
};

export const saveSessions = async (sessions: SavedSession[]): Promise<void> => {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [SESSIONS_KEY]: sessions });
};

/** Atomic read-modify-write of the saved-session list. */
export const updateSessions = async (update: (sessions: SavedSession[]) => SavedSession[]): Promise<SavedSession[]> =>
  withLock(LOCKS.sessions, async () => {
    const next = update(await getSessions());
    await saveSessions(next);
    return next;
  });

export const getStats = async (): Promise<Stats> => {
  if (!hasChromeStorage()) return DEFAULT_STATS;
  const result = await chrome.storage.local.get(STATS_KEY);
  return parseStats(result[STATS_KEY]);
};

export const saveStats = async (stats: Stats): Promise<void> => {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [STATS_KEY]: stats });
};

export const bumpStats = async (delta: Partial<Stats>): Promise<Stats> =>
  withLock(LOCKS.stats, async () => {
    const current = await getStats();
    const next: Stats = {
      tabsGrouped: current.tabsGrouped + (delta.tabsGrouped ?? 0),
      groupsCreated: current.groupsCreated + (delta.groupsCreated ?? 0),
      duplicatesClosed: current.duplicatesClosed + (delta.duplicatesClosed ?? 0),
    };
    await saveStats(next);
    return next;
  });

export const getActivityLog = async (): Promise<ActivityLogEntry[]> => {
  if (!hasChromeStorage()) return [];
  const result = await chrome.storage.local.get(ACTIVITY_LOG_KEY);
  return parseActivityLog(result[ACTIVITY_LOG_KEY]);
};

const MAX_LOG_ENTRIES = 50;

export const appendActivityLog = async (message: string, id: string): Promise<void> => {
  if (!hasChromeStorage()) return;
  await withLock(LOCKS.activityLog, async () => {
    const log = await getActivityLog();
    const next = [{ id, timestamp: Date.now(), message }, ...log].slice(0, MAX_LOG_ENTRIES);
    await chrome.storage.local.set({ [ACTIVITY_LOG_KEY]: next });
  });
};

export const BACKUP_VERSION = 1;

export const exportAllData = async (): Promise<string> => {
  const [settings, sessions, stats] = await Promise.all([getSettings(), getSessions(), getStats()]);
  return JSON.stringify({ version: BACKUP_VERSION, settings, sessions, stats }, null, 2);
};

export interface ParsedBackup {
  settings?: Settings;
  sessions?: SavedSession[];
  stats?: Stats;
}

/**
 * Parses and validates a backup file without writing anything. Throws a user-facing
 * Error for invalid JSON, a non-Array file, a newer backup version, or settings that
 * would not fit in chrome.storage.sync.
 */
export const parseBackup = (json: string): ParsedBackup => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('That file is not valid JSON');
  }
  if (!isRecord(parsed)) throw new Error('Not an Array backup file');
  const { version } = parsed;
  if (version !== undefined && (typeof version !== 'number' || version > BACKUP_VERSION)) {
    throw new Error('This backup was made by a newer version of Array');
  }
  if (parsed.settings === undefined && parsed.sessions === undefined && parsed.stats === undefined) {
    throw new Error('Not an Array backup file');
  }
  const backup: ParsedBackup = {};
  if (parsed.settings !== undefined) {
    const settings = parseSettings(parsed.settings);
    const sizeError = validateSettingsSize(settings);
    if (sizeError) throw new Error(sizeError);
    backup.settings = settings;
  }
  if (parsed.sessions !== undefined) backup.sessions = parseSessions(parsed.sessions);
  if (parsed.stats !== undefined) backup.stats = parseStats(parsed.stats);
  return backup;
};

/** Validates the whole file first, so a bad backup never leaves storage half-imported. */
export const importAllData = async (json: string): Promise<void> => {
  const { settings, sessions, stats } = parseBackup(json);
  if (settings) await saveSettings(settings);
  if (sessions) await withLock(LOCKS.sessions, () => saveSessions(sessions));
  if (stats) await withLock(LOCKS.stats, () => saveStats(stats));
};
