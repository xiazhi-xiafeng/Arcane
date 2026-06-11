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

  // ─── 加载数据 ───
  loadOrgs: async () => {
    set({ orgsLoading: true });
    try {
      const { data } = await orgApi.listMyOrgs();
      const resp = data as { success: boolean; data: OrgData[] };
      set({ orgs: resp.data ?? [] });
    } catch {
      // silent
    } finally {
      set({ orgsLoading: false });
    }
  },

  loadOrgDetail: async (orgId) => {
    try {
      const { data } = await orgApi.getOrg(orgId);
      const resp = data as { success: boolean; data: OrgData };
      set({ currentOrg: resp.data });
    } catch {
      // silent
    }
  },

  loadOrgMembers: async (orgId) => {
    set({ membersLoading: true });
    try {
      const { data } = await orgApi.listMembers(orgId);
      const resp = data as { success: boolean; data: OrgMemberData[] };
      set({ currentOrgMembers: resp.data ?? [] });
    } catch {
      // silent
    } finally {
      set({ membersLoading: false });
    }
  },

  loadOrgVaults: async (orgId) => {
    set({ vaultsLoading: true });
    try {
      const { data } = await orgApi.listOrgVaults(orgId);
      const resp = data as { success: boolean; data: VaultData[] };
      set({ currentOrgVaults: resp.data ?? [] });
    } catch {
      // silent
    } finally {
      set({ vaultsLoading: false });
    }
  },

  loadMyVaults: async () => {
    try {
      const { data } = await orgApi.listMyVaults();
      const resp = data as { success: boolean; data: VaultData[] };
      set({ myVaults: resp.data ?? [] });
    } catch {
      // silent
    }
  },

  loadVaultPermissions: async (vaultId) => {
    try {
      const { data } = await orgApi.listVaultPermissions(vaultId);
      const resp = data as { success: boolean; data: VaultPermissionData[] };
      set({ currentVaultPermissions: resp.data ?? [] });
    } catch {
      // silent
    }
  },

  // ─── 组织操作 ───
  createOrg: async (input) => {
    const { data } = await orgApi.createOrg(input);
    const resp = data as { success: boolean; data: { id: string } };
    await get().loadOrgs();
    return resp.data.id;
  },

  updateOrg: async (orgId, input) => {
    await orgApi.updateOrg(orgId, input);
    await get().loadOrgs();
    if (get().currentOrg?.id === orgId) {
      await get().loadOrgDetail(orgId);
    }
  },

  deleteOrg: async (orgId) => {
    await orgApi.deleteOrg(orgId);
    set((s) => ({
      orgs: s.orgs.filter((o) => o.id !== orgId),
      currentOrg: s.currentOrg?.id === orgId ? null : s.currentOrg,
    }));
  },

  // ─── 成员操作 ───
  addMember: async (orgId, userId, role) => {
    await orgApi.addMember(orgId, userId, role);
    await get().loadOrgMembers(orgId);
  },

  updateMemberRole: async (orgId, userId, role) => {
    await orgApi.updateMemberRole(orgId, userId, role);
    await get().loadOrgMembers(orgId);
  },

  removeMember: async (orgId, userId) => {
    await orgApi.removeMember(orgId, userId);
    await get().loadOrgMembers(orgId);
  },

  // ─── 密码库操作 ───
  createVault: async (input) => {
    const { data } = await orgApi.createVault(input);
    const resp = data as { success: boolean; data: { id: string } };
    await get().loadMyVaults();
    if (input.orgId) {
      await get().loadOrgVaults(input.orgId);
    }
    return resp.data.id;
  },

  updateVault: async (vaultId, input) => {
    await orgApi.updateVault(vaultId, input);
    await get().loadMyVaults();
  },

  deleteVault: async (vaultId) => {
    await orgApi.deleteVault(vaultId);
    set((s) => ({
      myVaults: s.myVaults.filter((v) => v.id !== vaultId),
      currentOrgVaults: s.currentOrgVaults.filter((v) => v.id !== vaultId),
    }));
  },

  // ─── 权限操作 ───
  grantVaultPermission: async (vaultId, userId, permission) => {
    await orgApi.grantVaultPermission(vaultId, userId, permission);
    await get().loadVaultPermissions(vaultId);
  },

  revokeVaultPermission: async (vaultId, userId) => {
    await orgApi.revokeVaultPermission(vaultId, userId);
    await get().loadVaultPermissions(vaultId);
  },

  setCurrentOrg: (org) => set({ currentOrg: org }),
  clearCurrentOrg: () => set({ currentOrg: null, currentOrgMembers: [], currentOrgVaults: [] }),
}));
