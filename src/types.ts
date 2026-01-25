export interface TabGroupData {
  origin: string;
  tabs: chrome.tabs.Tab[];
}

export interface GroupedTabs {
  [origin: string]: chrome.tabs.Tab[];
}
