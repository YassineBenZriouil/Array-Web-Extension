import { describe, expect, it } from 'vitest';
import { findMatchingRule, isBlocklisted, matchesPattern } from './rules';
import type { GroupingRule } from '../types';

describe('matchesPattern', () => {
  it('matches a wildcard subdomain pattern', () => {
    expect(matchesPattern('mail.google.com', '*.google.com')).toBe(true);
  });

  it('does not match the bare domain against a subdomain-only wildcard', () => {
    expect(matchesPattern('google.com', '*.google.com')).toBe(false);
  });

  it('matches an exact hostname pattern case-insensitively', () => {
    expect(matchesPattern('Notion.so', 'notion.so')).toBe(true);
  });
});

describe('findMatchingRule', () => {
  const rules: GroupingRule[] = [
    { id: '1', pattern: '*.atlassian.net', name: 'Work Docs', enabled: true },
    { id: '2', pattern: 'notion.so', name: 'Disabled Rule', enabled: false },
  ];

  it('returns the first enabled matching rule', () => {
    const rule = findMatchingRule('https://acme.atlassian.net/board', rules);
    expect(rule?.name).toBe('Work Docs');
  });

  it('skips disabled rules', () => {
    expect(findMatchingRule('https://notion.so/doc', rules)).toBeNull();
  });

  it('returns null when nothing matches', () => {
    expect(findMatchingRule('https://example.com', rules)).toBeNull();
  });
});

describe('isBlocklisted', () => {
  it('flags a hostname matching a blocklist pattern', () => {
    expect(isBlocklisted('https://secure.bank.com/login', ['*.bank.com'])).toBe(true);
  });

  it('does not flag a non-matching hostname', () => {
    expect(isBlocklisted('https://example.com', ['*.bank.com'])).toBe(false);
  });
});
