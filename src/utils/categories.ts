import type { CategoryDefinition } from '../types';

/** Built-in domain -> category groupings, used when Settings.useCategories is enabled. */
export const BUILTIN_CATEGORIES: CategoryDefinition[] = [
  {
    name: 'Entertainment',
    color: 'purple',
    domains: ['youtube', 'netflix', 'hulu', 'twitch', 'spotify', 'disneyplus', 'primevideo'],
  },
  {
    name: 'Social',
    color: 'pink',
    domains: ['facebook', 'twitter', 'x', 'instagram', 'reddit', 'linkedin', 'tiktok', 'threads'],
  },
  {
    name: 'Dev Tools',
    color: 'blue',
    domains: ['github', 'gitlab', 'stackoverflow', 'npmjs', 'vercel', 'netlify', 'atlassian', 'jira'],
  },
  {
    name: 'Shopping',
    color: 'green',
    domains: ['amazon', 'ebay', 'etsy', 'aliexpress', 'walmart', 'shopify'],
  },
  {
    name: 'Work Docs',
    color: 'cyan',
    domains: ['notion', 'docs', 'sheets', 'slides', 'dropbox', 'drive', 'confluence', 'asana', 'trello'],
  },
  {
    name: 'Email',
    color: 'yellow',
    domains: ['gmail', 'outlook', 'mail', 'protonmail'],
  },
];

export const categoryForDomain = (domainLabel: string): CategoryDefinition | null => {
  const lower = domainLabel.toLowerCase();
  return BUILTIN_CATEGORIES.find((cat) => cat.domains.includes(lower)) ?? null;
};
