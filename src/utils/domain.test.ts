import { describe, expect, it } from 'vitest';
import { formatOriginLabel, getDomainFromUrl, getRegistrableDomain } from './domain';

describe('getDomainFromUrl', () => {
  it('extracts the label from a simple .com domain', () => {
    expect(getDomainFromUrl('https://www.youtube.com/watch?v=1')).toBe('youtube');
  });

  it('drops a leading subdomain like mail.', () => {
    expect(getDomainFromUrl('https://mail.google.com/inbox')).toBe('google');
  });

  it('handles multi-part public suffixes correctly (regression for the old positional split bug)', () => {
    expect(getDomainFromUrl('https://www.bbc.co.uk/news')).toBe('bbc');
  });

  it('returns "Other" for unparseable input', () => {
    expect(getDomainFromUrl('not a url')).toBe('Other');
  });
});

describe('getRegistrableDomain', () => {
  it('returns the full registrable domain including a multi-part suffix', () => {
    expect(getRegistrableDomain('https://www.bbc.co.uk/news')).toBe('bbc.co.uk');
  });

  it('returns null for unparseable input', () => {
    expect(getRegistrableDomain('not a url')).toBeNull();
  });
});

describe('formatOriginLabel', () => {
  it('capitalizes the first letter only', () => {
    expect(formatOriginLabel('youtube')).toBe('Youtube');
  });
});
