import { create } from 'zustand';
import { folderApi, tagApi, vaultApi } from '../services/api';

export interface FolderData {
  id: string;
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
  itemCount: number;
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

  // 操作
  loadFolders: () => Promise<void>;
  loadTags: () => Promise<void>;
  loadItems: () => Promise<void>;
  setSelectedFolder: (id: string | null) => void;
  setSelectedTag: (tag: string | null) => void;
  setSearchQuery: (query: string) => void;
  setViewMode: (mode: 'list' | 'grid') => void;

  // 文件夹操作
  createFolder: (name: string, color?: string) => Promise<void>;
  updateFolder: (id: string, data: { name?: string; color?: string }) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;

  // 密码项操作
  createItem: (data: Parameters<typeof vaultApi.create>[0]) => Promise<void>;
  updateItem: (id: string, data: Parameters<typeof vaultApi.update>[1]) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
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

  // ─── 加载数据 ───
  loadFolders: async () => {
    set({ foldersLoading: true });
    try {
      const { data } = await folderApi.list();
      set({ folders: (data as { success: boolean; data: FolderData[] }).data ?? [] });
    } catch {
      // silent
    } finally {
      set({ foldersLoading: false });
    }
  },

  loadTags: async () => {
    set({ tagsLoading: true });
    try {
      const { data } = await tagApi.list();
      set({ tags: (data as { success: boolean; data: string[] }).data ?? [] });
    } catch {
      // silent
    } finally {
      set({ tagsLoading: false });
    }
  },

  loadItems: async () => {
    const { selectedFolderId, selectedTag } = get();
    set({ itemsLoading: true });
    try {
      const params: Record<string, string> = { limit: '200' };
      if (selectedFolderId) params.folderId = selectedFolderId;
      if (selectedTag) params.tag = selectedTag;

      const { data } = await vaultApi.list(params);
      const rawItems: VaultItemData[] = (data as { success: boolean; data: { items: VaultItemData[] } }).data?.items ?? [];
      set({ items: rawItems });
    } catch {
      // silent
    } finally {
      set({ itemsLoading: false });
    }
  },

  // ─── 筛选 ───
  setSelectedFolder: (id) => {
    set({ selectedFolderId: id, selectedTag: null });
  },

  setSelectedTag: (tag) => {
    set({ selectedTag: tag, selectedFolderId: null });
  },

  setSearchQuery: (query) => set({ searchQuery: query }),

  setViewMode: (mode) => set({ viewMode: mode }),

  // ─── 文件夹操作 ───
  createFolder: async (name, color) => {
    await folderApi.create({ name, color });
    await get().loadFolders();
  },

  updateFolder: async (id, data) => {
    await folderApi.update(id, data);
    await get().loadFolders();
  },

  deleteFolder: async (id) => {
    await folderApi.delete(id);
    set((s) => ({
      folders: s.folders.filter((f) => f.id !== id),
      selectedFolderId: s.selectedFolderId === id ? null : s.selectedFolderId,
    }));
  },

  // ─── 密码项操作 ───
  createItem: async (data) => {
    await vaultApi.create(data);
  },

  updateItem: async (id, data) => {
    await vaultApi.update(id, data);
  },

  deleteItem: async (id) => {
    await vaultApi.delete(id);
    set((s) => ({ items: s.items.filter((item) => item.id !== id) }));
  },
}));