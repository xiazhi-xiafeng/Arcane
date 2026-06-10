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

// 从 localStorage 恢复认证状态
function getInitialAuthState() {
  const token = localStorage.getItem('accessToken');
  const refreshToken = localStorage.getItem('refreshToken');
  const userId = localStorage.getItem('userId');
  return {
    token,
    refreshToken,
    isAuthenticated: !!token,
    requires2FA: false,
    userId,
  };
}

export const useAuthStore = create<AuthState>((set) => ({
  ...getInitialAuthState(),

  setTokens: (token, refreshToken) => {
    localStorage.setItem('accessToken', token);
    localStorage.setItem('refreshToken', refreshToken);
    set({ token, refreshToken, isAuthenticated: true });
  },

  setRequires2FA: (requires2FA) => set({ requires2FA }),

  setUserId: (userId) => {
    localStorage.setItem('userId', userId);
    set({ userId });
  },

  logout: () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('userId');
    set({
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      requires2FA: false,
      userId: null,
    });
  },

  clearTokens: () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    set({
      token: null,
      refreshToken: null,
      isAuthenticated: false,
    });
  },
}));
