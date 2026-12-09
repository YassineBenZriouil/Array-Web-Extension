export interface TabGroupData {
  origin: string;
  tabs: chrome.tabs.Tab[];
}

export type GroupedTabs = Record<string, chrome.tabs.Tab[]>;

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

export interface CategoryDefinition {
  name: string;
  color: GroupColor;
  domains: string[];
}
