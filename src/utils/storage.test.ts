import { describe, expect, it } from 'vitest';
import { getSettings, getStats } from './storage';
import { DEFAULT_SETTINGS, DEFAULT_STATS } from '../types';

describe('storage defaults outside the extension runtime', () => {
  it('getSettings falls back to DEFAULT_SETTINGS when chrome.storage is unavailable', async () => {
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('getStats falls back to DEFAULT_STATS when chrome.storage is unavailable', async () => {
    expect(await getStats()).toEqual(DEFAULT_STATS);
  });
});
