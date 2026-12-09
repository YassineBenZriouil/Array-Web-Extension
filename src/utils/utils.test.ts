import { describe, expect, it } from 'vitest';
import { findDuplicateTabs, findStaleTabs, groupTabsByOrigin, isAutoGroupableTab, isWebUrl } from './utils';
import { DEFAULT_SETTINGS } from '../types';

const makeTab = (overrides: Partial<chrome.tabs.Tab>): chrome.tabs.Tab => ({
    id: 1,
    index: 0,
    windowId: 1,
    highlighted: false,
    active: false,
    pinned: false,
    incognito: false,
    // Deprecated since Chrome 33 but still a required field of chrome.tabs.Tab.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    selected: false,
    discarded: false,
    frozen: false,
    lastAccessed: 0,
    autoDiscardable: true,
    groupId: -1,
    url: 'https://example.com',
    ...overrides,
});

describe('groupTabsByOrigin', () => {
  it('buckets ungrouped tabs by domain label', () => {
    const tabs = [
      makeTab({ id: 1, url: 'https://www.youtube.com/a' }),
      makeTab({ id: 2, url: 'https://www.youtube.com/b' }),
      makeTab({ id: 3, url: 'https://github.com/x' }),
    ];
    const groups = groupTabsByOrigin(tabs, { ...DEFAULT_SETTINGS, minGroupSize: 1 });
    expect(Object.keys(groups).sort()).toEqual(['Github', 'Youtube']);
    expect(groups.Youtube).toHaveLength(2);
  });

  it('excludes tabs already in a group', () => {
    const tabs = [makeTab({ id: 1, url: 'https://example.com', groupId: 5 })];
    expect(groupTabsByOrigin(tabs, DEFAULT_SETTINGS)).toEqual({});
  });

  it('drops buckets smaller than minGroupSize', () => {
    const tabs = [makeTab({ id: 1, url: 'https://example.com/a' })];
    expect(groupTabsByOrigin(tabs, { ...DEFAULT_SETTINGS, minGroupSize: 2 })).toEqual({});
  });

  it('skips pinned tabs', () => {
    const tabs = [makeTab({ id: 1, pinned: true }), makeTab({ id: 2 })];
    expect(groupTabsByOrigin(tabs, { ...DEFAULT_SETTINGS, minGroupSize: 1 }).Example?.map((t) => t.id)).toEqual([2]);
  });

  it('respects the blocklist', () => {
    const tabs = [makeTab({ id: 1, url: 'https://secure.bank.com/login' })];
    const settings = { ...DEFAULT_SETTINGS, minGroupSize: 1, blocklist: ['*.bank.com'] };
    expect(groupTabsByOrigin(tabs, settings)).toEqual({});
  });
});

describe('findDuplicateTabs', () => {
  it('flags every repeat of a URL after the first occurrence', () => {
    const tabs = [
      makeTab({ id: 1, url: 'https://example.com/a' }),
      makeTab({ id: 2, url: 'https://example.com/a' }),
      makeTab({ id: 3, url: 'https://example.com/b' }),
    ];
    expect(findDuplicateTabs(tabs).map((t) => t.id)).toEqual([2]);
  });
});

describe('findStaleTabs', () => {
  it('flags tabs untouched for more than 24h', () => {
    const now = 1_000_000_000_000;
    const tabs = [
      makeTab({ id: 1, lastAccessed: now - 1000 * 60 * 60 * 25 }),
      makeTab({ id: 2, lastAccessed: now - 1000 * 60 }),
    ];
    expect(findStaleTabs(tabs, now).map((t) => t.id)).toEqual([1]);
  });
});

describe('isAutoGroupableTab', () => {
  it('accepts ordinary web pages', () => {
    expect(isAutoGroupableTab(makeTab({ url: 'https://example.com' }))).toBe(true);
    expect(isAutoGroupableTab(makeTab({ url: 'http://example.com' }))).toBe(true);
  });

  it('rejects pinned tabs, tabs without an id and non-web pages', () => {
    expect(isAutoGroupableTab(makeTab({ pinned: true }))).toBe(false);
    expect(isAutoGroupableTab(makeTab({ id: undefined }))).toBe(false);
    for (const url of ['chrome://newtab/', 'chrome-extension://abc/index.html', 'about:blank', 'file:///tmp/a', undefined]) {
      expect(isAutoGroupableTab(makeTab({ url }))).toBe(false);
    }
    expect(isWebUrl('javascript:alert(1)')).toBe(false);
  });
});
