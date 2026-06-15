import axios from 'axios';
import { useAuthStore } from '../stores/authStore';
import { useToastStore } from '../stores/toastStore';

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
          // 刷新失败：通过 authStore 统一清除认证状态
          useAuthStore.getState().logout();
          window.location.href = '/login';
        }
      } else {
        // 无 refreshToken，直接跳转登录
        window.location.href = '/login';
      }
    }

    // 对网络错误和 5xx 服务端错误自动弹出全局 Toast
    // 4xx 业务错误由页面自行处理（表单级提示）
    if (!error.response) {
      useToastStore.getState().addToast('网络连接失败，请检查网络后重试', 'error');
    } else if (error.response.status >= 500) {
      useToastStore.getState().addToast('服务器错误，请稍后重试', 'error');
    }

    return Promise.reject(error);
  },
);

export default api;

// Auth API
export const authApi = {
  register: (username: string, masterPassword: string, hint?: string) =>
    api.post('/auth/register', { username, masterPassword, masterPasswordHint: hint }),

  login: (username: string, masterPassword: string) =>
    api.post('/auth/login', { username, masterPassword }),

  refresh: (refreshToken: string) =>
    api.post('/auth/refresh', { refreshToken }),

  getMe: () => api.get('/auth/me'),

  listUsers: () => api.get('/auth/users'),

  updateUserRole: (userId: string, role: 'admin' | 'user') =>
    api.put('/auth/users/role', { userId, role }),

  deleteUser: (userId: string) =>
    api.delete(`/auth/users/${userId}`),

  verifyMasterPassword: (masterPassword: string) =>
    api.post('/auth/verify-master-password', { masterPassword }),
};

// Vault API
export const vaultApi = {
  list: (params?: { page?: number; limit?: number; search?: string; tag?: string; folderId?: string; vaultId?: string; masterPassword?: string }) =>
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
    folderId?: string | null;
    vaultId?: string | null;
    expiresAt?: string | null;
  }) => {
    console.info('[vaultApi] create | title=%s | vaultId=%s | tags=%s', data.title, data.vaultId ?? 'personal', JSON.stringify(data.tags));
    return api.post('/vault/items', data);
  },

  update: (id: string, data: {
    masterPassword: string;
    title?: string;
    username?: string;
    password?: string;
    url?: string;
    notes?: string;
    tags?: string[];
    folderId?: string | null;
    vaultId?: string | null;
  }) => {
    console.info('[vaultApi] update | id=%s | vaultId=%s | tags=%s', id, data.vaultId ?? 'personal', JSON.stringify(data.tags));
    return api.put(`/vault/items/${id}`, data);
  },

  delete: (id: string) => api.delete(`/vault/items/${id}`),

  // 批量操作
  batchDelete: (itemIds: string[]) =>
    api.post('/vault/items/batch/delete', { itemIds }),

  batchMoveToFolder: (itemIds: string[], folderId: string | null) =>
    api.post('/vault/items/batch/move', { itemIds, folderId }),

  batchMoveToVault: (itemIds: string[], targetVaultId: string | null, masterPassword: string) =>
    api.post('/vault/items/batch/move-vault', { itemIds, targetVaultId, masterPassword }),

  batchRestore: (itemIds: string[]) =>
    api.post('/vault/items/batch/restore', { itemIds }),

  batchAddTags: (itemIds: string[], tags: string[]) =>
    api.post('/vault/items/batch/tags/add', { itemIds, tags }),

  batchRemoveTags: (itemIds: string[], tags: string[]) =>
    api.post('/vault/items/batch/tags/remove', { itemIds, tags }),

  getExpiring: (daysAhead: number = 30) =>
    api.get('/vault/expiring', { params: { daysAhead } }),

  searchByUrl: (url: string, masterPassword: string) =>
    api.get('/vault/search-by-url', { params: { url, masterPassword } }),
};

// Settings API
export const settingsApi = {
  get: () => api.get('/settings'),
  update: (data: Record<string, unknown>) => api.put('/settings', data),
};

// Folder API
export const folderApi = {
  list: (params?: { vaultId?: string }) =>
    api.get('/folders', { params }),

  create: (data: { name: string; icon?: string; color?: string; vaultId?: string | null }) =>
    api.post('/folders', data),

  update: (id: string, data: { name?: string; icon?: string; color?: string }) =>
    api.put(`/folders/${id}`, data),

  delete: (id: string) => api.delete(`/folders/${id}`),

  reorder: (orderedIds: string[]) =>
    api.put('/folders/reorder', { orderedIds }),
};

// Tag API
export const tagApi = {
  list: () => api.get('/vault/tags'),
};

// Export/Import API
export const exportApi = {
  export: (masterPassword: string, vaultId?: string, plaintext?: boolean) =>
    api.get('/vault/export', { params: { masterPassword, vaultId, plaintext } }),

  import: (masterPassword: string, data: object, vaultId?: string) =>
    api.post('/vault/import', { masterPassword, data, vaultId }),
};

// 2FA API
export const twoFactorApi = {
  getStatus: () => api.get('/2fa/status'),

  setup: () => api.post('/2fa/setup'),

  verifySetup: (token: string) => api.post('/2fa/verify-setup', { token }),

  verify: (token: string) => api.post('/2fa/verify', { token }),

  /** 2FA 登录验证（不需要 JWT，验证通过后返回 token） */
  verifyLogin: (userId: string, token: string) =>
    api.post('/2fa/verify-login', { userId, token }),

  disable: (token: string) => api.post('/2fa/disable', { token }),

  regenerateBackupCodes: (token: string) =>
    api.post('/2fa/backup-codes/regenerate', { token }),
};

// Audit API
export const auditApi = {
  list: (params?: { page?: number; limit?: number }) =>
    api.get('/audit', { params }),
};

// Organization API
export const orgApi = {
  // 组织管理
  createOrg: (data: { name: string; description?: string; icon?: string }) =>
    api.post('/org', data),

  listMyOrgs: () => api.get('/org'),

  getOrg: (orgId: string) => api.get(`/org/${orgId}`),

  updateOrg: (orgId: string, data: { name?: string; description?: string; icon?: string }) =>
    api.put(`/org/${orgId}`, data),

  deleteOrg: (orgId: string) => api.delete(`/org/${orgId}`),

  // 成员管理
  listMembers: (orgId: string) => api.get(`/org/${orgId}/members`),

  addMember: (orgId: string, userId: string, role: string) =>
    api.post(`/org/${orgId}/members`, { userId, role }),

  updateMemberRole: (orgId: string, userId: string, role: string) =>
    api.put(`/org/${orgId}/members/${userId}/role`, { role }),

  removeMember: (orgId: string, userId: string) =>
    api.delete(`/org/${orgId}/members/${userId}`),

  // 密码库管理
  createVault: (data: { orgId?: string | null; name: string; description?: string; icon?: string }) =>
    api.post('/org/vaults', data),

  listMyVaults: () => api.get('/org/vaults'),

  listOrgVaults: (orgId: string) => api.get(`/org/${orgId}/vaults`),

  updateVault: (vaultId: string, data: { name?: string; description?: string; icon?: string }) =>
    api.put(`/org/vaults/${vaultId}`, data),

  deleteVault: (vaultId: string) => api.delete(`/org/vaults/${vaultId}`),

  // 密码库权限管理
  listVaultPermissions: (vaultId: string) =>
    api.get(`/org/vaults/${vaultId}/permissions`),

  grantVaultPermission: (vaultId: string, userId: string, permission: string) =>
    api.post(`/org/vaults/${vaultId}/permissions`, { userId, permission }),

  revokeVaultPermission: (vaultId: string, userId: string) =>
    api.delete(`/org/vaults/${vaultId}/permissions/${userId}`),
};
