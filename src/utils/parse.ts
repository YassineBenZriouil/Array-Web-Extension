import {
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  type ActivityLogEntry,
  type BackgroundMessage,
  type BackgroundResponse,
  type GroupColor,
  type GroupingRule,
  type HistoryAction,
  type HistoryState,
  type HistorySubGroup,
  type SavedSession,
  type SessionTab,
  type Settings,
  type Stats,
} from '../types';
import { GROUP_COLORS } from './colors';

/*
 * Narrowing parsers for data that crosses a trust boundary: values read back from
 * chrome.storage (written by any past version of the extension) and user-imported
 * backup JSON. Each returns a well-typed value, dropping anything malformed.
 */

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';

export const isGroupColor = (value: unknown): value is GroupColor =>
  isString(value) && (GROUP_COLORS as readonly string[]).includes(value);

export const isTheme = (value: unknown): value is Settings['theme'] =>
  value === 'dark' || value === 'light' || value === 'system';

export const isColorMode = (value: unknown): value is Settings['colorMode'] => value === 'auto' || value === 'none';

const optionalString = (value: unknown): string | undefined => (isString(value) ? value : undefined);
const optionalColor = (value: unknown): GroupColor | undefined => (isGroupColor(value) ? value : undefined);
const numberArray = (value: unknown): number[] => (Array.isArray(value) ? value.filter(isNumber) : []);

/** Maps every element through `parse`, dropping the ones it rejects (null). */
const arrayOf = <T>(value: unknown, parse: (item: unknown) => T | null): T[] => {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  for (const item of value) {
    const parsed = parse(item);
    if (parsed !== null) out.push(parsed);
  }
  return out;
};

const parseRule = (value: unknown): GroupingRule | null => {
  if (!isRecord(value)) return null;
  const { id, pattern, name, color, enabled } = value;
  if (!isString(id) || !isString(pattern) || !isString(name)) return null;
  return { id, pattern, name, color: optionalColor(color), enabled: isBoolean(enabled) ? enabled : true };
};

const nullableNumber = (value: unknown, fallback: number | null): number | null =>
  value === null ? null : isNumber(value) ? value : fallback;

type BooleanSettingKey = {
  [K in keyof Settings]: Settings[K] extends boolean ? K : never;
}[keyof Settings];

/** Merges a stored/imported partial settings object over the defaults, field by field. */
export const parseSettings = (value: unknown): Settings => {
  if (!isRecord(value)) return DEFAULT_SETTINGS;
  const d = DEFAULT_SETTINGS;
  const bool = (key: BooleanSettingKey, fallback: boolean): boolean => {
    const v = value[key];
    return isBoolean(v) ? v : fallback;
  };
  const { minGroupSize, colorMode, theme, blocklist, rules, periodicGroupingMinutes, tabThresholdNudge } = value;
  return {
    autoGroupEnabled: bool('autoGroupEnabled', d.autoGroupEnabled),
    autoAppendEnabled: bool('autoAppendEnabled', d.autoAppendEnabled),
    crossWindow: bool('crossWindow', d.crossWindow),
    minGroupSize: isNumber(minGroupSize) ? minGroupSize : d.minGroupSize,
    useCategories: bool('useCategories', d.useCategories),
    colorMode: isColorMode(colorMode) ? colorMode : d.colorMode,
    theme: isTheme(theme) ? theme : d.theme,
    blocklist: Array.isArray(blocklist) ? blocklist.filter(isString) : d.blocklist,
    rules: Array.isArray(rules) ? arrayOf(rules, parseRule) : d.rules,
    hasSeenOnboarding: bool('hasSeenOnboarding', d.hasSeenOnboarding),
    periodicGroupingMinutes: nullableNumber(periodicGroupingMinutes, d.periodicGroupingMinutes),
    tabThresholdNudge: nullableNumber(tabThresholdNudge, d.tabThresholdNudge),
  };
};

export const parseStats = (value: unknown): Stats => {
  if (!isRecord(value)) return DEFAULT_STATS;
  const { tabsGrouped, groupsCreated, duplicatesClosed } = value;
  return {
    tabsGrouped: isNumber(tabsGrouped) ? tabsGrouped : DEFAULT_STATS.tabsGrouped,
    groupsCreated: isNumber(groupsCreated) ? groupsCreated : DEFAULT_STATS.groupsCreated,
    duplicatesClosed: isNumber(duplicatesClosed) ? duplicatesClosed : DEFAULT_STATS.duplicatesClosed,
  };
};

const parseSessionTab = (value: unknown): SessionTab | null => {
  if (!isRecord(value) || !isString(value.url)) return null;
  return {
    url: value.url,
    title: optionalString(value.title),
    groupName: optionalString(value.groupName),
    groupColor: optionalColor(value.groupColor),
  };
};

const parseSession = (value: unknown): SavedSession | null => {
  if (!isRecord(value)) return null;
  const { id, name, createdAt, tabs } = value;
  if (!isString(id) || !isString(name)) return null;
  return { id, name, createdAt: isNumber(createdAt) ? createdAt : 0, tabs: arrayOf(tabs, parseSessionTab) };
};

export const parseSessions = (value: unknown): SavedSession[] => arrayOf(value, parseSession);

const parseSubGroup = (value: unknown): HistorySubGroup | null => {
  if (!isRecord(value) || !isString(value.name)) return null;
  return {
    name: value.name,
    color: optionalColor(value.color),
    tabIds: numberArray(value.tabIds),
    groupId: isNumber(value.groupId) ? value.groupId : undefined,
  };
};

const parseHistoryAction = (value: unknown): HistoryAction | null => {
  if (!isRecord(value)) return null;
  const { id, type, timestamp, label } = value;
  if (!isString(id) || !isString(label)) return null;
  if (type !== 'group' && type !== 'group-all' && type !== 'ungroup') return null;
  return {
    id,
    type,
    timestamp: isNumber(timestamp) ? timestamp : 0,
    label,
    tabIds: numberArray(value.tabIds),
    groupName: optionalString(value.groupName),
    groupColor: optionalColor(value.groupColor),
    groupId: isNumber(value.groupId) ? value.groupId : undefined,
    subGroups: Array.isArray(value.subGroups) ? arrayOf(value.subGroups, parseSubGroup) : undefined,
  };
};

export const parseHistoryState = (value: unknown): HistoryState => {
  if (!isRecord(value)) return { undoStack: [], redoStack: [] };
  return {
    undoStack: arrayOf(value.undoStack, parseHistoryAction),
    redoStack: arrayOf(value.redoStack, parseHistoryAction),
  };
};

/** Narrows a runtime message to one the background worker understands. */
export const parseBackgroundMessage = (value: unknown): BackgroundMessage | null => {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case 'GROUP_ALL':
      return { type: 'GROUP_ALL' };
    case 'UNDO_LAST':
      return { type: 'UNDO_LAST' };
    case 'SETTINGS_UPDATED':
      return { type: 'SETTINGS_UPDATED', settings: parseSettings(value.settings) };
    default:
      return null;
  }
};

/** Narrows the background worker's reply; anything unrecognised counts as success, as before. */
export const parseBackgroundResponse = (value: unknown): BackgroundResponse => {
  if (isRecord(value) && value.ok === false) {
    return { ok: false, error: isString(value.error) ? value.error : 'Unknown error' };
  }
  return { ok: true };
};

const parseLogEntry = (value: unknown): ActivityLogEntry | null => {
  if (!isRecord(value)) return null;
  const { id, timestamp, message } = value;
  if (!isString(id) || !isNumber(timestamp) || !isString(message)) return null;
  return { id, timestamp, message };
};

export const parseActivityLog = (value: unknown): ActivityLogEntry[] => arrayOf(value, parseLogEntry);
