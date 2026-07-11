import type { HistoryAction } from '../types';
import { getHistoryState, saveHistoryState } from './storage';
import { createTabGroupRaw, ungroupTabs } from './tabActions';

const MAX_STACK = 20;

export const pushHistoryAction = async (action: HistoryAction): Promise<void> => {
  const state = await getHistoryState();
  const undoStack = [action, ...state.undoStack].slice(0, MAX_STACK);
  await saveHistoryState({ undoStack, redoStack: [] });
};

export const canUndo = async (): Promise<boolean> => (await getHistoryState()).undoStack.length > 0;
export const canRedo = async (): Promise<boolean> => (await getHistoryState()).redoStack.length > 0;

export const peekUndo = async (): Promise<HistoryAction | null> =>
  (await getHistoryState()).undoStack[0] ?? null;

/** Reverses the most recent action and moves it onto the redo stack. */
export const undoLast = async (): Promise<HistoryAction | null> => {
  const state = await getHistoryState();
  const [action, ...rest] = state.undoStack;
  if (!action) return null;

  await ungroupTabs(action.tabIds);

  await saveHistoryState({ undoStack: rest, redoStack: [action, ...state.redoStack].slice(0, MAX_STACK) });
  return action;
};

/** Re-applies the most recently undone action. */
export const redoLast = async (): Promise<HistoryAction | null> => {
  const state = await getHistoryState();
  const [action, ...rest] = state.redoStack;
  if (!action) return null;

  if (action.subGroups && action.subGroups.length > 0) {
    for (const group of action.subGroups) {
      await createTabGroupRaw(group.name, group.tabIds, group.color);
    }
  } else if (action.groupName) {
    await createTabGroupRaw(action.groupName, action.tabIds, action.groupColor);
  }

  await saveHistoryState({ undoStack: [action, ...state.undoStack].slice(0, MAX_STACK), redoStack: rest });
  return action;
};

export const clearHistory = async (): Promise<void> => {
  await saveHistoryState({ undoStack: [], redoStack: [] });
};
