import { create } from 'zustand';

const CLIPBOARD_TIMEOUT_KEY = 'arcane_clipboard_timeout';
const THEME_MODE_KEY = 'arcane_theme_mode';
const DEFAULT_TIMEOUT = 30; // 秒

type ThemeMode = 'light' | 'dark' | 'system';

interface SettingsState {
  clipboardTimeout: number;
  themeMode: ThemeMode;
  setClipboardTimeout: (seconds: number) => void;
  setThemeMode: (mode: ThemeMode) => void;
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

function loadThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_MODE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch { /* ignore */ }
  return 'system';
}

/** 根据主题模式计算实际亮/暗值 */
export function resolveThemeMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  clipboardTimeout: loadTimeout(),
  themeMode: loadThemeMode(),

  setClipboardTimeout: (seconds: number) => {
    const clamped = Math.min(300, Math.max(5, Math.round(seconds)));
    localStorage.setItem(CLIPBOARD_TIMEOUT_KEY, String(clamped));
    set({ clipboardTimeout: clamped });
  },

  setThemeMode: (mode: ThemeMode) => {
    localStorage.setItem(THEME_MODE_KEY, mode);
    set({ themeMode: mode });
  },
}));