import type { GroupColor } from './tabs';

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
