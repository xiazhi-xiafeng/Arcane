import { create } from 'zustand';
import { orgApi } from '../services/api';

export interface OrgData {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  memberCount: number;
  vaultCount: number;
  currentUserRole: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrgMemberData {
  id: string;
  userId: string;
  username: string;
  role: string;
  joinedAt: string;
}

export interface VaultData {
  id: string;
  orgId: string | null;
  name: string;
  description?: string;
  icon?: string;
  currentUserPermission: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface VaultPermissionData {
  id: string;
  userId: string;
  username: string;
  permission: string;
  grantedBy: string;
  createdAt: string;
}

interface OrgState {
  // 数据
  orgs: OrgData[];
  currentOrg: OrgData | null;
  currentOrgMembers: OrgMemberData[];
  currentOrgVaults: VaultData[];
  myVaults: VaultData[];
  currentVaultPermissions: VaultPermissionData[];

  // 加载状态
  orgsLoading: boolean;
  membersLoading: boolean;
  vaultsLoading: boolean;

  // 错误状态
  lastError: string | null;

  // 操作
  loadOrgs: () => Promise<void>;
  loadOrgDetail: (orgId: string) => Promise<void>;
  loadOrgMembers: (orgId: string) => Promise<void>;
  loadOrgVaults: (orgId: string) => Promise<void>;
  loadMyVaults: () => Promise<void>;
  loadVaultPermissions: (vaultId: string) => Promise<void>;

  createOrg: (data: { name: string; description?: string; icon?: string }) => Promise<string>;
  updateOrg: (orgId: string, data: { name?: string; description?: string; icon?: string }) => Promise<void>;
  deleteOrg: (orgId: string) => Promise<void>;

  addMember: (orgId: string, userId: string, role: string) => Promise<void>;
  updateMemberRole: (orgId: string, userId: string, role: string) => Promise<void>;
  removeMember: (orgId: string, userId: string) => Promise<void>;

  createVault: (data: { orgId?: string | null; name: string; description?: string; icon?: string }) => Promise<string>;
  updateVault: (vaultId: string, data: { name?: string; description?: string; icon?: string }) => Promise<void>;
  deleteVault: (vaultId: string) => Promise<void>;

  grantVaultPermission: (vaultId: string, userId: string, permission: string) => Promise<void>;
  revokeVaultPermission: (vaultId: string, userId: string) => Promise<void>;

  setCurrentOrg: (org: OrgData | null) => void;
  clearCurrentOrg: () => void;
  clearError: () => void;
}

/** 提取错误消息 */
function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return '未知错误';
}

export const useOrgStore = create<OrgState>((set, get) => ({
  orgs: [],
  currentOrg: null,
  currentOrgMembers: [],
  currentOrgVaults: [],
  myVaults: [],
  currentVaultPermissions: [],
  orgsLoading: false,
  membersLoading: false,
  vaultsLoading: false,
  lastError: null,

  // ─── 加载数据 ───
  loadOrgs: async () => {
    console.info('[OrgStore] loadOrgs: 开始加载组织列表');
    set({ orgsLoading: true, lastError: null });
    try {
      const { data } = await orgApi.listMyOrgs();
      const resp = data as { success: boolean; data: OrgData[] };
      console.info('[OrgStore] loadOrgs: 成功, count=%d', resp.data?.length ?? 0);
      set({ orgs: resp.data ?? [] });
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] loadOrgs: 失败 | error=%s', msg);
      set({ lastError: `加载组织列表失败: ${msg}` });
    } finally {
      set({ orgsLoading: false });
    }
  },

  loadOrgDetail: async (orgId) => {
    console.info('[OrgStore] loadOrgDetail: orgId=%s', orgId);
    set({ lastError: null });
    try {
      const { data } = await orgApi.getOrg(orgId);
      const resp = data as { success: boolean; data: OrgData };
      console.info('[OrgStore] loadOrgDetail: 成功 | name=%s', resp.data?.name);
      set({ currentOrg: resp.data });
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] loadOrgDetail: 失败 | orgId=%s | error=%s', orgId, msg);
      set({ lastError: `加载组织详情失败: ${msg}` });
    }
  },

  loadOrgMembers: async (orgId) => {
    console.info('[OrgStore] loadOrgMembers: orgId=%s', orgId);
    set({ membersLoading: true, lastError: null });
    try {
      const { data } = await orgApi.listMembers(orgId);
      const resp = data as { success: boolean; data: OrgMemberData[] };
      console.info('[OrgStore] loadOrgMembers: 成功 | count=%d', resp.data?.length ?? 0);
      set({ currentOrgMembers: resp.data ?? [] });
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] loadOrgMembers: 失败 | orgId=%s | error=%s', orgId, msg);
      set({ lastError: `加载成员列表失败: ${msg}` });
    } finally {
      set({ membersLoading: false });
    }
  },

  loadOrgVaults: async (orgId) => {
    console.info('[OrgStore] loadOrgVaults: orgId=%s', orgId);
    set({ vaultsLoading: true, lastError: null });
    try {
      const { data } = await orgApi.listOrgVaults(orgId);
      const resp = data as { success: boolean; data: VaultData[] };
      console.info('[OrgStore] loadOrgVaults: 成功 | count=%d', resp.data?.length ?? 0);
      set({ currentOrgVaults: resp.data ?? [] });
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] loadOrgVaults: 失败 | orgId=%s | error=%s', orgId, msg);
      set({ lastError: `加载密码库列表失败: ${msg}` });
    } finally {
      set({ vaultsLoading: false });
    }
  },

  loadMyVaults: async () => {
    console.info('[OrgStore] loadMyVaults: 开始加载我的密码库');
    set({ lastError: null });
    try {
      const { data } = await orgApi.listMyVaults();
      const resp = data as { success: boolean; data: VaultData[] };
      console.info('[OrgStore] loadMyVaults: 成功 | count=%d', resp.data?.length ?? 0);
      set({ myVaults: resp.data ?? [] });
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] loadMyVaults: 失败 | error=%s', msg);
      set({ lastError: `加载我的密码库失败: ${msg}` });
    }
  },

  loadVaultPermissions: async (vaultId) => {
    console.info('[OrgStore] loadVaultPermissions: vaultId=%s', vaultId);
    set({ lastError: null });
    try {
      const { data } = await orgApi.listVaultPermissions(vaultId);
      const resp = data as { success: boolean; data: VaultPermissionData[] };
      console.info('[OrgStore] loadVaultPermissions: 成功 | count=%d', resp.data?.length ?? 0);
      set({ currentVaultPermissions: resp.data ?? [] });
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] loadVaultPermissions: 失败 | vaultId=%s | error=%s', vaultId, msg);
      set({ lastError: `加载权限列表失败: ${msg}` });
    }
  },

  // ─── 组织操作 ───
  createOrg: async (input) => {
    console.info('[OrgStore] createOrg: name=%s', input.name);
    set({ lastError: null });
    try {
      const { data } = await orgApi.createOrg(input);
      const resp = data as { success: boolean; data: { id: string } };
      console.info('[OrgStore] createOrg: 成功 | id=%s', resp.data.id);
      await get().loadOrgs();
      return resp.data.id;
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] createOrg: 失败 | name=%s | error=%s', input.name, msg);
      set({ lastError: `创建组织失败: ${msg}` });
      throw err;
    }
  },

  updateOrg: async (orgId, input) => {
    console.info('[OrgStore] updateOrg: orgId=%s', orgId);
    set({ lastError: null });
    try {
      await orgApi.updateOrg(orgId, input);
      console.info('[OrgStore] updateOrg: 成功 | orgId=%s', orgId);
      await get().loadOrgs();
      if (get().currentOrg?.id === orgId) {
        await get().loadOrgDetail(orgId);
      }
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] updateOrg: 失败 | orgId=%s | error=%s', orgId, msg);
      set({ lastError: `更新组织失败: ${msg}` });
      throw err;
    }
  },

  deleteOrg: async (orgId) => {
    console.info('[OrgStore] deleteOrg: orgId=%s', orgId);
    set({ lastError: null });
    try {
      await orgApi.deleteOrg(orgId);
      console.info('[OrgStore] deleteOrg: 成功 | orgId=%s', orgId);
      set((s) => ({
        orgs: s.orgs.filter((o) => o.id !== orgId),
        currentOrg: s.currentOrg?.id === orgId ? null : s.currentOrg,
      }));
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] deleteOrg: 失败 | orgId=%s | error=%s', orgId, msg);
      set({ lastError: `删除组织失败: ${msg}` });
      throw err;
    }
  },

  // ─── 成员操作 ───
  addMember: async (orgId, userId, role) => {
    console.info('[OrgStore] addMember: orgId=%s | userId=%s | role=%s', orgId, userId, role);
    set({ lastError: null });
    try {
      await orgApi.addMember(orgId, userId, role);
      console.info('[OrgStore] addMember: 成功');
      await get().loadOrgMembers(orgId);
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] addMember: 失败 | error=%s', msg);
      set({ lastError: `添加成员失败: ${msg}` });
      throw err;
    }
  },

  updateMemberRole: async (orgId, userId, role) => {
    console.info('[OrgStore] updateMemberRole: orgId=%s | userId=%s | role=%s', orgId, userId, role);
    set({ lastError: null });
    try {
      await orgApi.updateMemberRole(orgId, userId, role);
      console.info('[OrgStore] updateMemberRole: 成功');
      await get().loadOrgMembers(orgId);
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] updateMemberRole: 失败 | error=%s', msg);
      set({ lastError: `更新角色失败: ${msg}` });
      throw err;
    }
  },

  removeMember: async (orgId, userId) => {
    console.info('[OrgStore] removeMember: orgId=%s | userId=%s', orgId, userId);
    set({ lastError: null });
    try {
      await orgApi.removeMember(orgId, userId);
      console.info('[OrgStore] removeMember: 成功');
      await get().loadOrgMembers(orgId);
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] removeMember: 失败 | error=%s', msg);
      set({ lastError: `移除成员失败: ${msg}` });
      throw err;
    }
  },

  // ─── 密码库操作 ───
  createVault: async (input) => {
    console.info('[OrgStore] createVault: name=%s | orgId=%s', input.name, input.orgId ?? 'personal');
    set({ lastError: null });
    try {
      const { data } = await orgApi.createVault(input);
      const resp = data as { success: boolean; data: { id: string } };
      console.info('[OrgStore] createVault: 成功 | id=%s', resp.data.id);
      await get().loadMyVaults();
      if (input.orgId) {
        await get().loadOrgVaults(input.orgId);
      }
      return resp.data.id;
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] createVault: 失败 | error=%s', msg);
      set({ lastError: `创建密码库失败: ${msg}` });
      throw err;
    }
  },

  updateVault: async (vaultId, input) => {
    console.info('[OrgStore] updateVault: vaultId=%s', vaultId);
    set({ lastError: null });
    try {
      await orgApi.updateVault(vaultId, input);
      console.info('[OrgStore] updateVault: 成功 | vaultId=%s', vaultId);
      await get().loadMyVaults();
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] updateVault: 失败 | error=%s', msg);
      set({ lastError: `更新密码库失败: ${msg}` });
      throw err;
    }
  },

  deleteVault: async (vaultId) => {
    console.info('[OrgStore] deleteVault: vaultId=%s', vaultId);
    set({ lastError: null });
    try {
      await orgApi.deleteVault(vaultId);
      console.info('[OrgStore] deleteVault: 成功 | vaultId=%s', vaultId);
      set((s) => ({
        myVaults: s.myVaults.filter((v) => v.id !== vaultId),
        currentOrgVaults: s.currentOrgVaults.filter((v) => v.id !== vaultId),
      }));
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] deleteVault: 失败 | error=%s', msg);
      set({ lastError: `删除密码库失败: ${msg}` });
      throw err;
    }
  },

  // ─── 权限操作 ───
  grantVaultPermission: async (vaultId, userId, permission) => {
    console.info('[OrgStore] grantVaultPermission: vaultId=%s | userId=%s | permission=%s', vaultId, userId, permission);
    set({ lastError: null });
    try {
      await orgApi.grantVaultPermission(vaultId, userId, permission);
      console.info('[OrgStore] grantVaultPermission: 成功');
      await get().loadVaultPermissions(vaultId);
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] grantVaultPermission: 失败 | error=%s', msg);
      set({ lastError: `授权失败: ${msg}` });
      throw err;
    }
  },

  revokeVaultPermission: async (vaultId, userId) => {
    console.info('[OrgStore] revokeVaultPermission: vaultId=%s | userId=%s', vaultId, userId);
    set({ lastError: null });
    try {
      await orgApi.revokeVaultPermission(vaultId, userId);
      console.info('[OrgStore] revokeVaultPermission: 成功');
      await get().loadVaultPermissions(vaultId);
    } catch (err) {
      const msg = getErrorMessage(err);
      console.error('[OrgStore] revokeVaultPermission: 失败 | error=%s', msg);
      set({ lastError: `撤销权限失败: ${msg}` });
      throw err;
    }
  },

  setCurrentOrg: (org) => set({ currentOrg: org }),
  clearCurrentOrg: () => set({ currentOrg: null, currentOrgMembers: [], currentOrgVaults: [] }),
  clearError: () => set({ lastError: null }),
}));
