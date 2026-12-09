import type { GroupedTabs, GroupColor, HistorySubGroup, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { formatOriginLabel, getDomainFromUrl, getRegistrableDomain } from './domain';
import { findMatchingRule, isBlocklisted } from './rules';
import { categoryForDomain } from './categories';
import { colorForKey } from './colors';
import { createTabGroupDetailed } from './tabActions';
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

/** Only real web pages are auto-grouped: never chrome://, extension, about:, file: or data: pages. */
export const isWebUrl = (url: string | undefined): boolean => !!url && /^https?:\/\//i.test(url);

/**
 * Whether background automation (auto-group, auto-append, periodic, context menu, shortcut)
 * may touch this tab: it has an id, is a web page, and is not pinned (grouping a pinned
 * tab unpins it). Window type is checked separately, since it needs an async lookup.
 */
export const isAutoGroupableTab = (tab: chrome.tabs.Tab): tab is chrome.tabs.Tab & { id: number; url: string } =>
  tab.id !== undefined && !tab.pinned && isWebUrl(tab.url);

export const groupTabsByOrigin = (
  tabs: chrome.tabs.Tab[],
  settings: Settings = DEFAULT_SETTINGS,
): GroupedTabs => {
  const buckets: GroupedTabs = {};
  for (const tab of tabs) {
    if (tab.groupId !== -1) continue; // already grouped
    if (tab.pinned) continue; // pinned tabs can't sit in a group; grouping would unpin them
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
 * undone and shows up in stats/activity history. Only the tabs actually grouped
 * (closed tabs dropped) are recorded. `windowId` pins the group to a window; by
 * default it is the first tab's window.
 */
export const createTabGroup = async (
  name: string,
  tabIds: number[],
  settings: Settings = DEFAULT_SETTINGS,
  windowId?: number,
): Promise<void> => {
  if (tabIds.length === 0) return;
  const color = colorForGroupName(name, settings);
  const result = await createTabGroupDetailed(name, tabIds, color, windowId);
  if (!result) return;
  const count = result.tabIds.length;

  await pushHistoryAction({
    id: crypto.randomUUID(),
    type: 'group',
    timestamp: Date.now(),
    label: `Grouped ${String(count)} tab${count === 1 ? '' : 's'} into "${name}"`,
    tabIds: result.tabIds,
    groupName: name,
    groupColor: color,
    groupId: result.groupId,
  });
  await bumpStats({ tabsGrouped: count, groupsCreated: 1 });
  await appendActivityLog(`Grouped ${String(count)} tab(s) into "${name}"`, crypto.randomUUID());
};

export interface GroupManyResult {
  /** Number of groups created or merged into. */
  count: number;
  /** One message per bucket that failed; the other buckets are still grouped and undoable. */
  errors: string[];
}

/**
 * Creates/merges multiple origin buckets in one go and records them as a
 * single composite history action, so one Undo reverses the whole batch
 * (used by "Group All" and the periodic/auto-group background flows).
 * A failing bucket doesn't abort the rest; its error is reported in `errors`.
 */
export const groupManyBucketsDetailed = async (
  buckets: Record<string, number[]>,
  settings: Settings = DEFAULT_SETTINGS,
  windowId?: number,
): Promise<GroupManyResult> => {
  const subGroups: HistorySubGroup[] = [];
  const errors: string[] = [];

  for (const [name, tabIds] of Object.entries(buckets)) {
    if (tabIds.length === 0) continue;
    const color = colorForGroupName(name, settings);
    try {
      const result = await createTabGroupDetailed(name, tabIds, color, windowId);
      if (result) subGroups.push({ name, color, tabIds: result.tabIds, groupId: result.groupId });
    } catch (e) {
      errors.push(`"${name}": ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (subGroups.length === 0) return { count: 0, errors };

  const allTabIds = subGroups.flatMap((g) => g.tabIds);
  const tabCount = allTabIds.length;
  const groupCount = subGroups.length;
  await pushHistoryAction({
    id: crypto.randomUUID(),
    type: 'group-all',
    timestamp: Date.now(),
    label: `Grouped ${String(tabCount)} tab${tabCount === 1 ? '' : 's'} into ${String(groupCount)} group${groupCount === 1 ? '' : 's'}`,
    tabIds: allTabIds,
    subGroups,
  });
  await bumpStats({ tabsGrouped: tabCount, groupsCreated: groupCount });
  await appendActivityLog(
    `Grouped ${String(tabCount)} tab(s) into ${String(groupCount)} group(s)`,
    crypto.randomUUID(),
  );
  return { count: groupCount, errors };
};

/** Backward-compatible form: returns the group count and logs (rather than throws) per-bucket failures. */
export const groupManyBuckets = async (
  buckets: Record<string, number[]>,
  settings: Settings = DEFAULT_SETTINGS,
  windowId?: number,
): Promise<number> => {
  const { count, errors } = await groupManyBucketsDetailed(buckets, settings, windowId);
  for (const error of errors) console.error('Array: failed to group', error);
  return count;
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
