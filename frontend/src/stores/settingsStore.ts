import { create } from 'zustand';

const CLIPBOARD_TIMEOUT_KEY = 'arcane_clipboard_timeout';
const DEFAULT_TIMEOUT = 30; // 秒

interface SettingsState {
  clipboardTimeout: number;
  setClipboardTimeout: (seconds: number) => void;
}

function loadTimeout(): number {
  try {
    const raw = localStorage.getItem(CLIPBOARD_TIMEOUT_KEY);
    if (raw) {
      const val = parseInt(raw, 10);
      if (val >= 5 && val <= 300) return val;
    }
  } catch { /* ignore */ }
  return DEFAULT_TIMEOUT;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  clipboardTimeout: loadTimeout(),

  setClipboardTimeout: (seconds: number) => {
    const clamped = Math.min(300, Math.max(5, Math.round(seconds)));
    localStorage.setItem(CLIPBOARD_TIMEOUT_KEY, String(clamped));
    set({ clipboardTimeout: clamped });
  },
}));