import type { BackgroundMessage, BackgroundResponse } from '../types';
import { parseBackgroundResponse } from './parse';
import { hasChromeApi } from './chromeApi';

export const sendToBackground = async (message: BackgroundMessage): Promise<BackgroundResponse> => {
  if (!hasChromeApi('runtime') || !('sendMessage' in chrome.runtime)) {
    return { ok: false, error: 'Extension runtime unavailable' };
  }
  try {
    const response: unknown = await chrome.runtime.sendMessage(message);
    return parseBackgroundResponse(response);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
};
