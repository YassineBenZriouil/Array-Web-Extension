import { describe, expect, it } from 'vitest';
import { plural } from './format';

describe('plural', () => {
  it('uses the singular for exactly one', () => {
    expect(plural(1, 'tab')).toBe('1 tab');
  });
  it('uses the plural for zero and many', () => {
    expect(plural(0, 'tab')).toBe('0 tabs');
    expect(plural(4, 'group')).toBe('4 groups');
  });
  it('accepts an irregular plural', () => {
    expect(plural(2, 'match', 'matches')).toBe('2 matches');
    expect(plural(1, 'match', 'matches')).toBe('1 match');
  });
});
