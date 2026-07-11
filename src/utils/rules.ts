import type { GroupingRule } from '../types';
import { getHostname } from './domain';

/** Converts a simple glob ("*.atlassian.net") into an anchored regex. */
const globToRegExp = (pattern: string): RegExp => {
  const escaped = pattern
    .toLowerCase()
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
};

export const matchesPattern = (hostname: string, pattern: string): boolean => {
  try {
    return globToRegExp(pattern).test(hostname.toLowerCase());
  } catch {
    return false;
  }
};

/** First enabled rule whose pattern matches the tab's hostname, if any. */
export const findMatchingRule = (url: string, rules: GroupingRule[]): GroupingRule | null => {
  const hostname = getHostname(url);
  if (!hostname) return null;
  return rules.find((rule) => rule.enabled && matchesPattern(hostname, rule.pattern)) ?? null;
};

export const isBlocklisted = (url: string, blocklist: string[]): boolean => {
  const hostname = getHostname(url);
  if (!hostname) return false;
  return blocklist.some((pattern) => matchesPattern(hostname, pattern));
};
