import type { Settings } from './settings';

export type BackgroundMessage =
  | { type: 'GROUP_ALL' }
  | { type: 'UNDO_LAST' }
  | { type: 'SETTINGS_UPDATED'; settings: Settings };

export type BackgroundResponse =
  | { ok: true }
  | { ok: false; error: string };
