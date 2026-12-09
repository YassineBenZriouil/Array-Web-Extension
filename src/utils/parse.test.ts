import { describe, expect, it } from 'vitest';
import { parseBackgroundMessage, parseHistoryState, parseSessions, parseSettings } from './parse';
import { nonEmpty } from './arrays';
import { DEFAULT_SETTINGS } from '../types';

describe('parseSettings', () => {
  it('falls back to defaults for non-object input', () => {
    expect(parseSettings('oops')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid fields and drops mistyped ones', () => {
    const parsed = parseSettings({ minGroupSize: 3, theme: 'neon', blocklist: ['a.com', 4], rules: [{ id: 'x' }] });
    expect(parsed.minGroupSize).toBe(3);
    expect(parsed.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(parsed.blocklist).toEqual(['a.com']);
    expect(parsed.rules).toEqual([]);
  });
});

describe('parseSessions / parseHistoryState', () => {
  it('drops malformed entries', () => {
    expect(parseSessions([{ id: '1', name: 'A', createdAt: 1, tabs: [{ url: 'https://a.com' }, {}] }, 'x'])).toEqual([
      { id: '1', name: 'A', createdAt: 1, tabs: [{ url: 'https://a.com' }] },
    ]);
    expect(parseHistoryState(null)).toEqual({ undoStack: [], redoStack: [] });
  });
});

describe('parseBackgroundMessage', () => {
  it('rejects unknown message types', () => {
    expect(parseBackgroundMessage({ type: 'GROUP_ALL' })).toEqual({ type: 'GROUP_ALL' });
    expect(parseBackgroundMessage({ type: 'NOPE' })).toBeNull();
  });
});

describe('nonEmpty', () => {
  it('returns null for empty arrays and a tuple otherwise', () => {
    expect(nonEmpty([])).toBeNull();
    expect(nonEmpty([1, 2])).toEqual([1, 2]);
  });
});
