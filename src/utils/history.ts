import type { HistoryAction, HistorySubGroup } from '../types';
import { getHistoryState, updateHistoryState } from './storage';
import { createTabGroupDetailed, ungroupTabsStrict } from './tabActions';
import { hasChromeApi } from './chromeApi';

const MAX_STACK = 20;

/** What undo/redo needs to know about a tab that still exists. `groupTitle` is null when ungrouped. */
export interface LiveTabInfo {
  groupTitle: string | null;
  /** Chrome group id, or null when ungrouped. Optional for callers that only know titles. */
  groupId?: number | null;
  windowId: number;
}

export type LiveTabMap = ReadonlyMap<number, LiveTabInfo>;

/** The groups an action touched: its sub-groups, or one pseudo-group for a single-group action. */
const partsOf = (action: HistoryAction): HistorySubGroup[] =>
  action.subGroups && action.subGroups.length > 0
    ? action.subGroups
    : [{ name: action.groupName ?? '', color: action.groupColor, tabIds: action.tabIds, groupId: action.groupId }];

const rebuild = (action: HistoryAction, parts: HistorySubGroup[]): HistoryAction | null => {
  const kept = parts.filter((p) => p.tabIds.length > 0);
  if (kept.length === 0) return null;
  const tabIds = kept.flatMap((p) => p.tabIds);
  if (action.subGroups && action.subGroups.length > 0) return { ...action, tabIds, subGroups: kept };
  return { ...action, tabIds, groupId: kept[0]?.groupId };
};

/**
 * Narrows an action to the tabs undo may still touch: tabs that exist and still sit in the
 * group the action created (matched by group id, so renaming or recolouring the group in
 * between doesn't matter; by title for old entries recorded without an id). A tab closed,
 * ungrouped or moved into another group since then is left alone. Returns null when
 * nothing is left to undo.
 */
export const pruneForUndo = (action: HistoryAction, live: LiveTabMap): HistoryAction | null => {
  const hasNames = (action.subGroups?.length ?? 0) > 0 || action.groupName !== undefined;
  return rebuild(
    action,
    partsOf(action).map((part) => ({
      ...part,
      tabIds: part.tabIds.filter((id) => {
        const info = live.get(id);
        if (info?.groupTitle === undefined || info.groupTitle === null) return false;
        if (part.groupId !== undefined && info.groupId !== undefined) return info.groupId === part.groupId;
        return !hasNames || info.groupTitle === part.name;
      }),
    })),
  );
};

/** Narrows an action to the tabs redo may still regroup: tabs that exist and are ungrouped. */
export const pruneForRedo = (action: HistoryAction, live: LiveTabMap): HistoryAction | null =>
  rebuild(
    action,
    partsOf(action).map((part) => ({
      ...part,
      tabIds: part.tabIds.filter((id) => live.get(id)?.groupTitle === null),
    })),
  );

/** Snapshot of every open tab's group title, used to validate history against reality. */
export const getLiveTabMap = async (): Promise<Map<number, LiveTabInfo>> => {
  const map = new Map<number, LiveTabInfo>();
  if (!hasChromeApi('tabs')) return map;
  const [tabs, groups] = await Promise.all([
    chrome.tabs.query({}),
    hasChromeApi('tabGroups') ? chrome.tabGroups.query({}) : Promise.resolve([]),
  ]);
  const titles = new Map(groups.map((g) => [g.id, g.title ?? '']));
  for (const tab of tabs) {
    if (tab.id === undefined) continue;
    const groupTitle = tab.groupId === -1 ? null : (titles.get(tab.groupId) ?? '');
    map.set(tab.id, { groupTitle, groupId: tab.groupId === -1 ? null : tab.groupId, windowId: tab.windowId });
  }
  return map;
};

export const pushHistoryAction = async (action: HistoryAction): Promise<void> => {
  await updateHistoryState((state) =>
    Promise.resolve({
      state: { undoStack: [action, ...state.undoStack].slice(0, MAX_STACK), redoStack: [] },
      result: undefined,
    }),
  );
};

export const canUndo = async (): Promise<boolean> => (await getHistoryState()).undoStack.length > 0;
export const canRedo = async (): Promise<boolean> => (await getHistoryState()).redoStack.length > 0;

export const peekUndo = async (): Promise<HistoryAction | null> =>
  (await getHistoryState()).undoStack[0] ?? null;

/**
 * Reverses the most recent action that still has live tabs and moves it onto the redo
 * stack. Actions whose tabs have all been closed or regrouped since are discarded on the
 * way, so Undo never silently does nothing. Returns the (pruned) action, or null.
 */
export const undoLast = async (): Promise<HistoryAction | null> =>
  updateHistoryState(async (state) => {
    const live = await getLiveTabMap();
    let undoStack = state.undoStack;
    while (undoStack.length > 0) {
      const [action, ...rest] = undoStack;
      undoStack = rest;
      if (!action) break;
      const pruned = pruneForUndo(action, live);
      if (!pruned) continue;
      await ungroupTabsStrict(pruned.tabIds);
      return {
        state: { undoStack, redoStack: [pruned, ...state.redoStack].slice(0, MAX_STACK) },
        result: pruned,
      };
    }
    return { state: { undoStack, redoStack: state.redoStack }, result: null };
  });

/** Re-applies the most recently undone action that still has live, ungrouped tabs. */
export const redoLast = async (): Promise<HistoryAction | null> =>
  updateHistoryState(async (state) => {
    const live = await getLiveTabMap();
    let redoStack = state.redoStack;
    while (redoStack.length > 0) {
      const [action, ...rest] = redoStack;
      redoStack = rest;
      if (!action) break;
      const pruned = pruneForRedo(action, live);
      if (!pruned) continue;

      // Record only what was actually regrouped, so a later Undo matches reality.
      const done: HistorySubGroup[] = [];
      for (const part of partsOf(pruned)) {
        if (!part.name) continue;
        const windowId = part.tabIds.map((id) => live.get(id)?.windowId).find((w) => w !== undefined);
        const result = await createTabGroupDetailed(part.name, part.tabIds, part.color, windowId);
        if (result) done.push({ ...part, tabIds: result.tabIds, groupId: result.groupId });
      }
      const applied = rebuild(pruned, done);
      if (!applied) continue;
      return {
        state: { undoStack: [applied, ...state.undoStack].slice(0, MAX_STACK), redoStack },
        result: applied,
      };
    }
    return { state: { undoStack: state.undoStack, redoStack }, result: null };
  });

export const clearHistory = async (): Promise<void> => {
  await updateHistoryState(() => Promise.resolve({ state: { undoStack: [], redoStack: [] }, result: undefined }));
};
