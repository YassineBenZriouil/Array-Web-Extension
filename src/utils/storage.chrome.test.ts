import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type HistoryAction, type SavedSession, type Settings } from '../types';
import {
  SYNC_QUOTA_BYTES_PER_ITEM,
  StorageQuotaError,
  appendActivityLog,
  bumpStats,
  exportAllData,
  getActivityLog,
  getHistoryState,
  getSessions,
  getSettings,
  getStats,
  importAllData,
  parseBackup,
  saveSessions,
  saveSettings,
  saveStats,
  settingsSizeBytes,
  trySaveSettings,
  validateSettingsSize,
} from './storage';
import { pushHistoryAction } from './history';

/**
 * Async in-memory chrome.storage fake. Every get/set yields to the event loop, so
 * unserialised read-modify-write sequences interleave (and lose updates) just like the
 * real API does when popup and worker write at once.
 */
const makeArea = () => {
  let data: Record<string, unknown> = {};
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  return {
    get: async (key: string) => {
      await tick();
      return key in data ? { [key]: structuredClone(data[key]) } : {};
    },
    set: async (items: Record<string, unknown>) => {
      await tick();
      data = { ...data, ...structuredClone(items) };
    },
    clear: () => {
      data = {};
    },
    QUOTA_BYTES_PER_ITEM: SYNC_QUOTA_BYTES_PER_ITEM,
  };
};

const sync = makeArea();
const local = makeArea();

beforeEach(() => {
  sync.clear();
  local.clear();
  vi.stubGlobal('chrome', { storage: { sync, local, onChanged: { addListener: vi.fn(), removeListener: vi.fn() } } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const action = (id: string): HistoryAction => ({
  id,
  type: 'group',
  timestamp: 1,
  label: id,
  tabIds: [1],
  groupName: 'G',
});

describe('concurrent read-modify-write is serialised', () => {
  it('bumpStats loses no increments', async () => {
    await Promise.all(Array.from({ length: 25 }, () => bumpStats({ tabsGrouped: 1, groupsCreated: 2 })));
    expect(await getStats()).toMatchObject({ tabsGrouped: 25, groupsCreated: 50 });
  });

  it('appendActivityLog keeps every entry', async () => {
    await Promise.all(Array.from({ length: 10 }, (_, i) => appendActivityLog(`m${String(i)}`, `id${String(i)}`)));
    expect((await getActivityLog()).map((e) => e.id).sort()).toEqual(
      Array.from({ length: 10 }, (_, i) => `id${String(i)}`).sort(),
    );
  });

  it('pushHistoryAction keeps every action and caps the stack at 20', async () => {
    await Promise.all(Array.from({ length: 5 }, (_, i) => pushHistoryAction(action(`a${String(i)}`))));
    expect((await getHistoryState()).undoStack).toHaveLength(5);
    await Promise.all(Array.from({ length: 30 }, (_, i) => pushHistoryAction(action(`b${String(i)}`))));
    expect((await getHistoryState()).undoStack).toHaveLength(20);
  });
});

describe('sync quota', () => {
  const bigSettings = (): Settings => ({
    ...DEFAULT_SETTINGS,
    blocklist: Array.from({ length: 600 }, (_, i) => `*.blocked-site-${String(i)}.example.com`),
  });

  it('accepts default settings', async () => {
    expect(validateSettingsSize(DEFAULT_SETTINGS)).toBeNull();
    await saveSettings(DEFAULT_SETTINGS);
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('rejects settings over 8 KB with a StorageQuotaError and writes nothing', async () => {
    const settings = bigSettings();
    expect(settingsSizeBytes(settings)).toBeGreaterThan(SYNC_QUOTA_BYTES_PER_ITEM);
    expect(validateSettingsSize(settings)).toMatch(/too large/);
    await expect(saveSettings(settings)).rejects.toBeInstanceOf(StorageQuotaError);
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await trySaveSettings(settings)).toMatchObject({ ok: false });
  });

  it('counts multi-byte characters as UTF-8 bytes', () => {
    const ascii = { ...DEFAULT_SETTINGS, blocklist: ['a'] };
    const emoji = { ...DEFAULT_SETTINGS, blocklist: ['\u{1F600}'] };
    expect(settingsSizeBytes(emoji) - settingsSizeBytes(ascii)).toBe(3);
  });
});

describe('export / import round trip', () => {
  const session: SavedSession = {
    id: 's1',
    name: 'Work',
    createdAt: 42,
    tabs: [
      { url: 'https://a.example', title: 'A', groupName: 'Docs', groupColor: 'blue' },
      { url: 'https://b.example', title: undefined, groupName: '', groupColor: undefined },
    ],
  };
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    autoGroupEnabled: true,
    blocklist: ['*.bank.com'],
    rules: [{ id: 'r', pattern: '*.atlassian.net', name: 'Jira', color: 'purple', enabled: true }],
    periodicGroupingMinutes: 15,
  };

  it('restores exactly what was exported', async () => {
    await saveSettings(settings);
    await saveSessions([session]);
    await saveStats({ tabsGrouped: 3, groupsCreated: 2, duplicatesClosed: 1 });
    const json = await exportAllData();

    sync.clear();
    local.clear();
    await importAllData(json);

    expect(await getSettings()).toEqual(settings);
    expect(await getSessions()).toEqual([JSON.parse(JSON.stringify(session))]);
    expect(await getStats()).toEqual({ tabsGrouped: 3, groupsCreated: 2, duplicatesClosed: 1 });
  });

  it('rejects invalid JSON, foreign files and newer versions without writing', async () => {
    await saveStats({ tabsGrouped: 7, groupsCreated: 1, duplicatesClosed: 0 });
    await expect(importAllData('{nope')).rejects.toThrow(/not valid JSON/);
    await expect(importAllData('[]')).rejects.toThrow(/Not an Array backup/);
    await expect(importAllData('{"foo":1}')).rejects.toThrow(/Not an Array backup/);
    await expect(importAllData('{"version":99,"stats":{}}')).rejects.toThrow(/newer version/);
    expect((await getStats()).tabsGrouped).toBe(7);
  });

  it('rejects an oversized settings backup before touching sessions or stats', async () => {
    const huge = {
      settings: { ...DEFAULT_SETTINGS, blocklist: Array.from({ length: 600 }, (_, i) => `x${String(i)}.example.com`) },
      stats: { tabsGrouped: 1, groupsCreated: 1, duplicatesClosed: 1 },
    };
    await expect(importAllData(JSON.stringify(huge))).rejects.toThrow(/too large/);
    expect((await getStats()).tabsGrouped).toBe(0);
  });

  it('drops malformed entries and fills missing settings from defaults', () => {
    const backup = parseBackup(
      JSON.stringify({ settings: { minGroupSize: 'x', theme: 'light' }, sessions: [{ id: 1 }, session] }),
    );
    expect(backup.settings).toEqual({ ...DEFAULT_SETTINGS, theme: 'light' });
    expect(backup.sessions?.map((s) => s.id)).toEqual(['s1']);
    expect(backup.stats).toBeUndefined();
  });
});
