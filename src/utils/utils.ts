import type { GroupedTabs, GroupColor, HistorySubGroup, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { formatOriginLabel, getDomainFromUrl, getRegistrableDomain } from './domain';
import { findMatchingRule, isBlocklisted } from './rules';
import { categoryForDomain } from './categories';
import { colorForKey } from './colors';
import { createTabGroupRaw } from './tabActions';
import { pushHistoryAction } from './history';
import { bumpStats, appendActivityLog } from './storage';

export { getOpenTabs, ungroupTabs } from './tabActions';

interface ResolvedGroup {
  name: string;
  color?: GroupColor;
}

export const resolveGroupFor = (tab: chrome.tabs.Tab, settings: Settings): ResolvedGroup | null => {
  if (!tab.url) return null;
  if (isBlocklisted(tab.url, settings.blocklist)) return null;

  const rule = findMatchingRule(tab.url, settings.rules);
  if (rule) return { name: rule.name, color: rule.color };

  const domainLabel = getDomainFromUrl(tab.url);
  if (settings.useCategories) {
    const category = categoryForDomain(domainLabel);
    if (category) return { name: category.name, color: category.color };
  }

  const formatted = formatOriginLabel(domainLabel);
  const color = settings.colorMode === 'auto' ? colorForKey(domainLabel) : undefined;
  return { name: formatted, color };
};

export const groupTabsByOrigin = (
  tabs: chrome.tabs.Tab[],
  settings: Settings = DEFAULT_SETTINGS,
): GroupedTabs => {
  const buckets: GroupedTabs = {};
  for (const tab of tabs) {
    if (tab.groupId !== -1) continue; // already grouped
    const resolved = resolveGroupFor(tab, settings);
    if (!resolved) continue;
    (buckets[resolved.name] ??= []).push(tab);
  }

  if (settings.minGroupSize <= 1) return buckets;

  return Object.fromEntries(
    Object.entries(buckets).filter(([, tabs]) => tabs.length >= settings.minGroupSize),
  );
};

const colorForGroupName = (name: string, settings: Settings): GroupColor | undefined => {
  if (settings.colorMode !== 'auto') return undefined;
  const rule = settings.rules.find((r) => r.enabled && r.name === name);
  if (rule?.color) return rule.color;
  const category = categoryForDomain(name.toLowerCase());
  if (category) return category.color;
  return colorForKey(name);
};

/**
 * Creates (or merges into) a tab group, then records the action so it can be
 * undone and shows up in stats/activity history.
 */
export const createTabGroup = async (
  name: string,
  tabIds: number[],
  settings: Settings = DEFAULT_SETTINGS,
): Promise<void> => {
  if (tabIds.length === 0) return;
  const color = colorForGroupName(name, settings);
  await createTabGroupRaw(name, tabIds, color);

  await pushHistoryAction({
    id: crypto.randomUUID(),
    type: 'group',
    timestamp: Date.now(),
    label: `Grouped ${tabIds.length} tab${tabIds.length === 1 ? '' : 's'} into "${name}"`,
    tabIds,
    groupName: name,
    groupColor: color,
  });
  await bumpStats({ tabsGrouped: tabIds.length, groupsCreated: 1 });
  await appendActivityLog(`Grouped ${tabIds.length} tab(s) into "${name}"`, crypto.randomUUID());
};

/**
 * Creates/merges multiple origin buckets in one go and records them as a
 * single composite history action, so one Undo reverses the whole batch
 * (used by "Group All" and the periodic/auto-group background flows).
 */
export const groupManyBuckets = async (
  buckets: Record<string, number[]>,
  settings: Settings = DEFAULT_SETTINGS,
): Promise<number> => {
  const subGroups: HistorySubGroup[] = [];

  for (const [name, tabIds] of Object.entries(buckets)) {
    if (tabIds.length === 0) continue;
    const color = colorForGroupName(name, settings);
    await createTabGroupRaw(name, tabIds, color);
    subGroups.push({ name, color, tabIds });
  }

  if (subGroups.length === 0) return 0;

  const allTabIds = subGroups.flatMap((g) => g.tabIds);
  await pushHistoryAction({
    id: crypto.randomUUID(),
    type: 'group-all',
    timestamp: Date.now(),
    label: `Grouped ${allTabIds.length} tab${allTabIds.length === 1 ? '' : 's'} into ${subGroups.length} group${subGroups.length === 1 ? '' : 's'}`,
    tabIds: allTabIds,
    subGroups,
  });
  await bumpStats({ tabsGrouped: allTabIds.length, groupsCreated: subGroups.length });
  await appendActivityLog(
    `Grouped ${allTabIds.length} tab(s) into ${subGroups.length} group(s)`,
    crypto.randomUUID(),
  );
  return subGroups.length;
};

/** Tabs sharing the exact same URL — candidates for de-duplication. */
export const findDuplicateTabs = (tabs: chrome.tabs.Tab[]): chrome.tabs.Tab[] => {
  const seen = new Set<string>();
  const duplicates: chrome.tabs.Tab[] = [];
  for (const tab of tabs) {
    if (!tab.url) continue;
    if (seen.has(tab.url)) {
      duplicates.push(tab);
    } else {
      seen.add(tab.url);
    }
  }
  return duplicates;
};

const STALE_THRESHOLD_MS = 1000 * 60 * 60 * 24; // 24h

/** Typed as always present, but Chrome < 121 leaves `lastAccessed` unset at runtime. */
const lastAccessedOf = (tab: chrome.tabs.Tab): number | undefined => tab.lastAccessed;

export const findStaleTabs = (tabs: chrome.tabs.Tab[], now: number): chrome.tabs.Tab[] =>
  tabs.filter((t) => {
    const lastAccessed = lastAccessedOf(t);
    return lastAccessed !== undefined && now - lastAccessed > STALE_THRESHOLD_MS;
  });

export { getRegistrableDomain };
