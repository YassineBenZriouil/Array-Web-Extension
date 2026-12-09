import type { GroupColor } from './tabs';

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

export interface HistoryState {
  undoStack: HistoryAction[];
  redoStack: HistoryAction[];
}
