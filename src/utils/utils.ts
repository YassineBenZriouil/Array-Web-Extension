import type { GroupedTabs } from '../types';

// Extract domain name (e.g., "youtube" from "www.youtube.com")
const getDomainFromUrl = (url: string): string => {
  try {
    const hostname = new URL(url).hostname;
    // Remove www. and get the main part
    const cleanHostname = hostname.replace(/^www\./, '');
    const parts = cleanHostname.split('.');
    if (parts.length > 2) {
      // Handle cases like maps.google.com -> google
      return parts[parts.length - 2]; 
    }
    return parts[0];
  } catch {
    return 'Other';
  }
};

export const getOpenTabs = async (): Promise<chrome.tabs.Tab[]> => {
  // Check if running in extension environment
  if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.query) {
    return await chrome.tabs.query({ currentWindow: true });
  }
  return [];
};

export const groupTabsByOrigin = (tabs: chrome.tabs.Tab[]): GroupedTabs => {
  return tabs.reduce((acc, tab) => {
    // Skip tabs that are already in a group
    if (tab.groupId !== -1) return acc; 
    
    if (!tab.url) return acc;

    const origin = getDomainFromUrl(tab.url);
    // Capitalize first letter
    const formattedOrigin = origin.charAt(0).toUpperCase() + origin.slice(1);

    if (!acc[formattedOrigin]) {
      acc[formattedOrigin] = [];
    }
    acc[formattedOrigin].push(tab);
    return acc;
  }, {} as GroupedTabs);
};

export const createTabGroup = async (name: string, tabIds: number[]) => {
  if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.tabGroups) return;

  const groupId = await chrome.tabs.group({ tabIds });
  await chrome.tabGroups.update(groupId, { title: name, collapsed: false });
};

export const ungroupTabs = async (tabIds: number[]) => {
  if (typeof chrome === 'undefined' || !chrome.tabs) return;
  try {
    // ungroup accepts an integer or array of integers
    await chrome.tabs.ungroup(tabIds);
  } catch (e) {
    console.error("Failed to ungroup tabs", e);
  }
};
