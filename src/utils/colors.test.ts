import { describe, expect, it } from 'vitest';
import { colorForKey, GROUP_COLORS } from './colors';

describe('colorForKey', () => {
  it('is deterministic for the same key', () => {
    expect(colorForKey('youtube')).toBe(colorForKey('youtube'));
  });

  it('is case-insensitive', () => {
    expect(colorForKey('YouTube')).toBe(colorForKey('youtube'));
  });

  it('always returns one of the known tab group colors', () => {
    expect(GROUP_COLORS).toContain(colorForKey('some-random-domain'));
  });
});
