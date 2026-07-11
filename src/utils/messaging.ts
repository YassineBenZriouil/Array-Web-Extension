import type { BackgroundMessage, BackgroundResponse } from '../types';

export const sendToBackground = async (message: BackgroundMessage): Promise<BackgroundResponse> => {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
    return { ok: false, error: 'Extension runtime unavailable' };
  }
  try {
    const response = (await chrome.runtime.sendMessage(message)) as BackgroundResponse | undefined;
    return response ?? { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
};
