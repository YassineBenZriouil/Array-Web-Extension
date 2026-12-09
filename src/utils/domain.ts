// Deep import of tldts' prebuilt minified bundle (packed suffix data): halves the popup's
// largest chunk versus the package's `module` entry. Typed in src/types/tldts-min.d.ts.
import { getDomain, getDomainWithoutSuffix, getSubdomain } from 'tldts/dist/index.esm.min.js';

/**
 * Registrable domain label used for display/grouping (e.g. "bbc" for
 * bbc.co.uk, "github" for github.com, "foo" for foo.github.io — tldts
 * resolves the full public suffix so multi-part TLDs don't get mis-split).
 */
export const getDomainFromUrl = (url: string): string => {
  try {
    const hostname = new URL(url).hostname;
    const label = getDomainWithoutSuffix(hostname, { allowPrivateDomains: true });
    return label || hostname || 'Other';
  } catch {
    return 'Other';
  }
};

/** Full registrable domain (e.g. "bbc.co.uk"), used for rules/blocklist matching. */
export const getRegistrableDomain = (url: string): string | null => {
  try {
    const hostname = new URL(url).hostname;
    return getDomain(hostname, { allowPrivateDomains: true });
  } catch {
    return null;
  }
};

export const getHostname = (url: string): string | null => {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
};

export const getSubdomainOf = (url: string): string | null => {
  try {
    const hostname = new URL(url).hostname;
    return getSubdomain(hostname, { allowPrivateDomains: true });
  } catch {
    return null;
  }
};

export const formatOriginLabel = (domainLabel: string): string =>
  domainLabel.charAt(0).toUpperCase() + domainLabel.slice(1);
