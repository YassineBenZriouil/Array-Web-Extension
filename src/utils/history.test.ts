import { describe, expect, it } from 'vitest';
import type { HistoryAction } from '../types';
import { type LiveTabInfo, pruneForRedo, pruneForUndo } from './history';

const live = (entries: [number, string | null][]): Map<number, LiveTabInfo> =>
  new Map(entries.map(([id, groupTitle]) => [id, { groupTitle, windowId: 1 }]));

const single: HistoryAction = {
  id: 'a',
  type: 'group',
  timestamp: 0,
  label: 'Grouped 3 tabs into "Docs"',
  tabIds: [1, 2, 3],
  groupName: 'Docs',
  groupColor: 'blue',
};

const composite: HistoryAction = {
  id: 'b',
  type: 'group-all',
  timestamp: 0,
  label: 'Grouped 4 tabs into 2 groups',
  tabIds: [1, 2, 3, 4],
  subGroups: [
    { name: 'Docs', color: 'blue', tabIds: [1, 2] },
    { name: 'Mail', color: 'red', tabIds: [3, 4] },
  ],
};

describe('pruneForUndo', () => {
  it('keeps only live tabs still in a group with the action title', () => {
    // 2 was closed, 3 was moved into another group by the user.
    const pruned = pruneForUndo(single, live([[1, 'Docs'], [3, 'Other']]));
    expect(pruned?.tabIds).toEqual([1]);
  });

  it('returns null when every tab is gone or ungrouped', () => {
    expect(pruneForUndo(single, live([[1, null]]))).toBeNull();
  });

  it('prunes each sub-group and drops empty ones', () => {
    const pruned = pruneForUndo(composite, live([[1, 'Docs'], [2, 'Docs'], [3, null], [4, 'Docs']]));
    expect(pruned?.subGroups).toEqual([{ name: 'Docs', color: 'blue', tabIds: [1, 2] }]);
    expect(pruned?.tabIds).toEqual([1, 2]);
  });
});

describe('pruneForUndo with recorded group ids', () => {
  const withId: HistoryAction = { ...single, groupId: 7 };
  const liveById = (entries: [number, number | null, string | null][]): Map<number, LiveTabInfo> =>
    new Map(entries.map(([id, groupId, groupTitle]) => [id, { groupId, groupTitle, windowId: 1 }]));

  it('still undoes after the user renamed the group', () => {
    const pruned = pruneForUndo(withId, liveById([[1, 7, 'Renamed'], [2, 7, 'Renamed']]));
    expect(pruned?.tabIds).toEqual([1, 2]);
    expect(pruned?.groupId).toBe(7);
  });

  it('leaves tabs moved into a different group of the same name alone', () => {
    expect(pruneForUndo(withId, liveById([[1, 8, 'Docs']]))).toBeNull();
  });
});

describe('pruneForRedo', () => {
  it('keeps only live, ungrouped tabs', () => {
    const pruned = pruneForRedo(single, live([[1, null], [2, 'Elsewhere']]));
    expect(pruned?.tabIds).toEqual([1]);
    expect(pruned?.groupName).toBe('Docs');
  });

  it('returns null when nothing can be regrouped', () => {
    expect(pruneForRedo(composite, live([]))).toBeNull();
  });

  it('keeps composite structure for surviving sub-groups', () => {
    const pruned = pruneForRedo(composite, live([[3, null], [4, null]]));
    expect(pruned?.subGroups).toEqual([{ name: 'Mail', color: 'red', tabIds: [3, 4] }]);
  });
});
