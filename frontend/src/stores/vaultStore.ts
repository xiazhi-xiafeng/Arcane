import { create } from 'zustand';
import { folderApi, tagApi, vaultApi } from '../services/api';
import { getErrorMessage } from '../utils/error';

export interface FolderData {
  id: string;
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
  itemCount: number;
  vaultId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VaultItemData {
  id: string;
  title: string;
  username?: string;
  password: string;
  url?: string;
  notes?: string;
  tags: string[];
  folderId: string | null;
  vaultId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface VaultState {
  // 数据
  folders: FolderData[];
  tags: string[];
  items: VaultItemData[];

  // 筛选状态
  selectedFolderId: string | null; // null = 全部, '__uncategorized__' = 未分类
  selectedTag: string | null;
  searchQuery: string;
  viewMode: 'list' | 'grid';

  // 加载状态
  foldersLoading: boolean;
  tagsLoading: boolean;
  itemsLoading: boolean;

  // 错误状态
  lastError: string | null;

  // 操作
  loadFolders: (vaultId?: string | null) => Promise<void>;
  loadTags: () => Promise<void>;
  loadItems: () => Promise<void>;
  setSelectedFolder: (id: string | null) => void;
  setSelectedTag: (tag: string | null) => void;
  setSearchQuery: (query: string) => void;
  setViewMode: (mode: 'list' | 'grid') => void;

  // 文件夹操作
  createFolder: (name: string, vaultId?: string | null) => Promise<void>;
  updateFolder: (id: string, data: { name?: string; color?: string }) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;

  // 密码项操作
  createItem: (data: Parameters<typeof vaultApi.create>[0]) => Promise<void>;
  updateItem: (id: string, data: Parameters<typeof vaultApi.update>[1]) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;

  clearError: () => void;
}

export const useVaultStore = create<VaultState>((set, get) => ({
  folders: [],
  tags: [],
  items: [],
  selectedFolderId: null,
  selectedTag: null,
  searchQuery: '',
  viewMode: 'list',
  foldersLoading: false,
  tagsLoading: false,
  itemsLoading: false,
  lastError: null,

  // ─── 加载数据 ───
  loadFolders: async (vaultId?: string | null) => {
    console.info('[VaultStore] loadFolders: 开始加载文件夹 | vaultId=%s', vaultId ?? '全部');
    set({ foldersLoading: true, lastError: null });
    try {
      const params = vaultId !== undefined ? { vaultId: vaultId ?? '' } : undefined;
      const { data } = await folderApi.list(params);
      const folders = (data as { success: boolean; data: FolderData[] }).data ?? [];
      console.info('[VaultStore] loadFolders: 成功 | count=%d | vaultId=%s', folders.length, vaultId ?? '全部');
      set({ folders });
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[VaultStore] loadFolders: 失败 | error=%s', msg);
      set({ lastError: `加载文件夹失败: ${msg}` });
    } finally {
      set({ foldersLoading: false });
    }
  },

  loadTags: async () => {
    console.info('[VaultStore] loadTags: 开始加载标签');
    set({ tagsLoading: true, lastError: null });
    try {
      const { data } = await tagApi.list();
      const tags = (data as { success: boolean; data: string[] }).data ?? [];
      console.info('[VaultStore] loadTags: 成功 | count=%d', tags.length);
      set({ tags });
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[VaultStore] loadTags: 失败 | error=%s', msg);
      set({ lastError: `加载标签失败: ${msg}` });
    } finally {
      set({ tagsLoading: false });
    }
  },

  loadItems: async () => {
    const { selectedFolderId, selectedTag } = get();
    console.info('[VaultStore] loadItems: folderId=%s | tag=%s', selectedFolderId ?? 'all', selectedTag ?? 'all');
    set({ itemsLoading: true, lastError: null });
    try {
      const params: Record<string, string> = { limit: '200' };
      if (selectedFolderId) params.folderId = selectedFolderId;
      if (selectedTag) params.tag = selectedTag;

      const { data } = await vaultApi.list(params);
      const rawItems: VaultItemData[] = (data as { success: boolean; data: { items: VaultItemData[] } }).data?.items ?? [];
      console.info('[VaultStore] loadItems: 成功 | count=%d', rawItems.length);
      set({ items: rawItems });
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[VaultStore] loadItems: 失败 | error=%s', msg);
      set({ lastError: `加载密码项失败: ${msg}` });
    } finally {
      set({ itemsLoading: false });
    }
  },

  // ─── 筛选 ───
  setSelectedFolder: (id) => {
    console.info('[VaultStore] setSelectedFolder: %s', id ?? 'all');
    set({ selectedFolderId: id, selectedTag: null });
  },

  setSelectedTag: (tag) => {
    console.info('[VaultStore] setSelectedTag: %s', tag ?? 'all');
    set({ selectedTag: tag, selectedFolderId: null });
  },

  setSearchQuery: (query) => set({ searchQuery: query }),

  setViewMode: (mode) => set({ viewMode: mode }),

  // ─── 文件夹操作 ───
  createFolder: async (name, vaultId) => {
    console.info('[VaultStore] createFolder: name=%s | vaultId=%s', name, vaultId ?? '-');
    set({ lastError: null });
    try {
      await folderApi.create({ name, vaultId: vaultId ?? null });
      console.info('[VaultStore] createFolder: 成功');
      await get().loadFolders();
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[VaultStore] createFolder: 失败 | error=%s', msg);
      set({ lastError: `创建文件夹失败: ${msg}` });
      throw err;
    }
  },

  updateFolder: async (id, data) => {
    console.info('[VaultStore] updateFolder: id=%s', id);
    set({ lastError: null });
    try {
      await folderApi.update(id, data);
      console.info('[VaultStore] updateFolder: 成功');
      await get().loadFolders();
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[VaultStore] updateFolder: 失败 | error=%s', msg);
      set({ lastError: `更新文件夹失败: ${msg}` });
      throw err;
    }
  },

  deleteFolder: async (id) => {
    console.info('[VaultStore] deleteFolder: id=%s', id);
    set({ lastError: null });
    try {
      await folderApi.delete(id);
      console.info('[VaultStore] deleteFolder: 成功');
      set((s) => ({
        folders: s.folders.filter((f) => f.id !== id),
        selectedFolderId: s.selectedFolderId === id ? null : s.selectedFolderId,
      }));
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[VaultStore] deleteFolder: 失败 | error=%s', msg);
      set({ lastError: `删除文件夹失败: ${msg}` });
      throw err;
    }
  },

  // ─── 密码项操作 ───
  createItem: async (data) => {
    console.info('[VaultStore] createItem: title=%s | vaultId=%s', data.title?.substring(0, 20), data.vaultId ?? 'personal');
    set({ lastError: null });
    try {
      await vaultApi.create(data);
      console.info('[VaultStore] createItem: 成功');
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[VaultStore] createItem: 失败 | error=%s', msg);
      set({ lastError: `创建密码项失败: ${msg}` });
      throw err;
    }
  },

  updateItem: async (id, data) => {
    console.info('[VaultStore] updateItem: id=%s', id);
    set({ lastError: null });
    try {
      await vaultApi.update(id, data);
      console.info('[VaultStore] updateItem: 成功');
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[VaultStore] updateItem: 失败 | error=%s', msg);
      set({ lastError: `更新密码项失败: ${msg}` });
      throw err;
    }
  },

  deleteItem: async (id) => {
    console.info('[VaultStore] deleteItem: id=%s', id);
    set({ lastError: null });
    try {
      await vaultApi.delete(id);
      console.info('[VaultStore] deleteItem: 成功');
      set((s) => ({ items: s.items.filter((item) => item.id !== id) }));
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[VaultStore] deleteItem: 失败 | error=%s', msg);
      set({ lastError: `删除密码项失败: ${msg}` });
      throw err;
    }
  },

  clearError: () => set({ lastError: null }),
}));
