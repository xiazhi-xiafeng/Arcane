import axios from 'axios';

const api = axios.create({
  baseURL: '/api/v1',
  headers: { 'Content-Type': 'application/json' },
});

// 请求拦截器 - 自动添加 JWT token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// 响应拦截器 - 处理 401 自动刷新
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) {
        try {
          const { data } = await axios.post('/api/v1/auth/refresh', { refreshToken });
          localStorage.setItem('accessToken', data.data.accessToken);
          localStorage.setItem('refreshToken', data.data.refreshToken);
          original.headers.Authorization = `Bearer ${data.data.accessToken}`;
          return api(original);
        } catch {
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  },
);

export default api;

// Auth API
export const authApi = {
  register: (masterPassword: string, hint?: string) =>
    api.post('/auth/register', { masterPassword, masterPasswordHint: hint }),

  login: (masterPassword: string) =>
    api.post('/auth/login', { masterPassword }),

  refresh: (refreshToken: string) =>
    api.post('/auth/refresh', { refreshToken }),

  getMe: () => api.get('/auth/me'),
};

// Vault API
export const vaultApi = {
  list: (params?: { page?: number; limit?: number; search?: string }) =>
    api.get('/vault/items', { params }),

  get: (id: string, masterPassword: string) =>
    api.get(`/vault/items/${id}`, { params: { masterPassword } }),

  create: (data: {
    masterPassword: string;
    title: string;
    username?: string;
    password: string;
    url?: string;
    notes?: string;
    tags?: string[];
  }) => api.post('/vault/items', data),

  update: (id: string, data: {
    masterPassword: string;
    title?: string;
    username?: string;
    password?: string;
    url?: string;
    notes?: string;
  }) => api.put(`/vault/items/${id}`, data),

  delete: (id: string) => api.delete(`/vault/items/${id}`),
};

// Settings API
export const settingsApi = {
  get: () => api.get('/settings'),
  update: (data: Record<string, unknown>) => api.put('/settings', data),
};