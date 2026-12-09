import { describe, expect, it } from 'vitest';
import type { SessionTab } from '../types';
import { planRestoreGroups, toSessionTabs } from './sessions';

const tab = (overrides: Partial<chrome.tabs.Tab>): chrome.tabs.Tab =>
  ({ id: 1, index: 0, windowId: 1, groupId: -1, pinned: false, incognito: false, ...overrides }) as chrome.tabs.Tab;

describe('toSessionTabs', () => {
  it('captures url, group title and colour, keeping untitled groups', () => {
    const groups = new Map([
      [10, { title: 'Docs', color: 'blue' as const }],
      [11, { title: '', color: 'red' as const }],
    ]);
    const result = toSessionTabs(
      [
        tab({ url: 'https://a.example', title: 'A', groupId: 10 }),
        tab({ url: 'https://b.example', groupId: 11 }),
        tab({ url: 'https://c.example' }),
      ],
      groups,
    );
    expect(result).toEqual([
      { url: 'https://a.example', title: 'A', groupName: 'Docs', groupColor: 'blue' },
      { url: 'https://b.example', title: undefined, groupName: '', groupColor: 'red' },
      { url: 'https://c.example', title: undefined, groupName: undefined, groupColor: undefined },
    ]);
  });

  it('falls back to pendingUrl for tabs still loading and skips tabs with no url', () => {
    const result = toSessionTabs([tab({ pendingUrl: 'https://p.example' }), tab({})], new Map());
    expect(result.map((t) => t.url)).toEqual(['https://p.example']);
  });

  it('saves a tab ungrouped when its group vanished before lookup', () => {
    expect(toSessionTabs([tab({ url: 'https://a.example', groupId: 99 })], new Map())[0]?.groupName).toBeUndefined();
  });
});

describe('planRestoreGroups', () => {
  const tabs: SessionTab[] = [
    { url: 'https://a', groupName: 'Docs', groupColor: 'blue' },
    { url: 'https://b' },
    { url: 'https://c', groupName: 'Docs' },
    { url: 'https://d', groupName: '' },
  ];

  it('groups created tab ids by saved group, index-aligned', () => {
    const plan = planRestoreGroups(tabs, [101, 102, 103, 104]);
    expect(plan.get('Docs')).toEqual({ tabIds: [101, 103], color: 'blue' });
    expect(plan.get('')).toEqual({ tabIds: [104], color: undefined });
    expect(plan.size).toBe(2);
  });

  it('skips tabs that failed to open without shifting later ones', () => {
    const plan = planRestoreGroups(tabs, [undefined, 102, 103, undefined]);
    expect(plan.get('Docs')).toEqual({ tabIds: [103], color: 'blue' });
    expect(plan.has('')).toBe(false);
  });
});
