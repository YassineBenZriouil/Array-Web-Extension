import type { GroupColor } from './tabs';

export interface GroupingRule {
  id: string;
  /** Glob-ish pattern, e.g. "*.atlassian.net" or "notion.so" */
  pattern: string;
  name: string;
  color?: GroupColor;
  enabled: boolean;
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
