export interface TabGroupData {
  origin: string;
  tabs: chrome.tabs.Tab[];
}

export interface GroupedTabs {
  [origin: string]: chrome.tabs.Tab[];
}

export type GroupColor =
  | 'grey'
  | 'blue'
  | 'red'
  | 'yellow'
  | 'green'
  | 'pink'
  | 'purple'
  | 'cyan'
  | 'orange';

export interface GroupingRule {
  id: string;
  /** Glob-ish pattern, e.g. "*.atlassian.net" or "notion.so" */
  pattern: string;
  name: string;
  color?: GroupColor;
  enabled: boolean;
}

export interface CategoryDefinition {
  name: string;
  color: GroupColor;
  domains: string[];
}

export interface Settings {
  autoGroupEnabled: boolean;
  autoAppendEnabled: boolean;
  crossWindow: boolean;
  minGroupSize: number;
  useCategories: boolean;
  colorMode: 'auto' | 'none';
  theme: 'dark' | 'light' | 'system';
  blocklist: string[];
  rules: GroupingRule[];
  hasSeenOnboarding: boolean;
  periodicGroupingMinutes: number | null;
  tabThresholdNudge: number | null;
}

export const DEFAULT_SETTINGS: Settings = {
  autoGroupEnabled: false,
  autoAppendEnabled: true,
  crossWindow: false,
  minGroupSize: 2,
  useCategories: false,
  colorMode: 'auto',
  theme: 'dark',
  blocklist: [],
  rules: [],
  hasSeenOnboarding: false,
  periodicGroupingMinutes: null,
  tabThresholdNudge: null,
};

export type HistoryActionType = 'group' | 'group-all' | 'ungroup';

export interface HistorySubGroup {
  name: string;
  color?: GroupColor;
  tabIds: number[];
}

export interface HistoryAction {
  id: string;
  type: HistoryActionType;
  timestamp: number;
  label: string;
  /** tabIds affected, so an ungroup can be reversed by re-grouping */
  tabIds: number[];
  /** group name/color needed to redo a single 'group' action */
  groupName?: string;
  groupColor?: GroupColor;
  /** for 'group-all', the individual groups that make up this composite action */
  subGroups?: HistorySubGroup[];
}

export interface SessionTab {
  url: string;
  title?: string;
  groupName?: string;
  groupColor?: GroupColor;
}

export interface SavedSession {
  id: string;
  name: string;
  createdAt: number;
  tabs: SessionTab[];
}

export interface Stats {
  tabsGrouped: number;
  groupsCreated: number;
  duplicatesClosed: number;
}

export const DEFAULT_STATS: Stats = {
  tabsGrouped: 0,
  groupsCreated: 0,
  duplicatesClosed: 0,
};

export type BackgroundMessage =
  | { type: 'GROUP_ALL' }
  | { type: 'UNDO_LAST' }
  | { type: 'SETTINGS_UPDATED'; settings: Settings };

export type BackgroundResponse =
  | { ok: true }
  | { ok: false; error: string };
