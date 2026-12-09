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

export interface ActivityLogEntry {
  id: string;
  timestamp: number;
  message: string;
}
