import { create } from 'zustand';

interface AuthState {
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  requires2FA: boolean;
  userId: string | null;
  username: string | null;
  role: string | null;
  // 主密码仅保存在内存中，不持久化到任何存储
  masterPassword: string | null;

  setTokens: (access: string, refresh: string) => void;
  setRequires2FA: (required: boolean) => void;
  setUserId: (id: string) => void;
  setUsername: (username: string) => void;
  setRole: (role: string) => void;
  setMasterPassword: (password: string) => void;
  logout: () => void;
  clearTokens: () => void;
}

// 从 localStorage 恢复认证状态（不含 masterPassword）
function getInitialAuthState() {
  const token = localStorage.getItem('accessToken');
  const refreshToken = localStorage.getItem('refreshToken');
  const userId = localStorage.getItem('userId');
  const username = localStorage.getItem('username');
  const role = localStorage.getItem('role');
  return {
    token,
    refreshToken,
    isAuthenticated: !!token,
    requires2FA: false,
    userId,
    username,
    role,
    masterPassword: null as string | null,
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

  setUsername: (username) => {
    localStorage.setItem('username', username);
    set({ username });
  },

  setRole: (role) => {
    localStorage.setItem('role', role);
    set({ role });
  },

  setMasterPassword: (masterPassword) => set({ masterPassword }),

  logout: () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('userId');
    localStorage.removeItem('username');
    localStorage.removeItem('role');
    set({
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      requires2FA: false,
      userId: null,
      username: null,
      role: null,
      masterPassword: null,
    });
  },

  clearTokens: () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    set({
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      masterPassword: null,
    });
  },
}));
