import { create } from 'zustand';

interface AuthState {
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  requires2FA: boolean;
  userId: string | null;

  setTokens: (access: string, refresh: string) => void;
  setRequires2FA: (required: boolean) => void;
  setUserId: (id: string) => void;
  logout: () => void;
  clearTokens: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  refreshToken: null,
  isAuthenticated: false,
  requires2FA: false,
  userId: null,

  setTokens: (token, refreshToken) =>
    set({ token, refreshToken, isAuthenticated: true }),

  setRequires2FA: (requires2FA) => set({ requires2FA }),

  setUserId: (userId) => set({ userId }),

  logout: () =>
    set({
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      requires2FA: false,
      userId: null,
    }),

  clearTokens: () =>
    set({
      token: null,
      refreshToken: null,
      isAuthenticated: false,
    }),
}));