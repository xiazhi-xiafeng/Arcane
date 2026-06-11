/**
 * OrgService 单元测试
 * 专注测试权限逻辑和边界条件
 *
 * 运行: cd backend && pnpm test
 */

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from '../models/schema.js';
import { OrgService } from '../services/org.service.js';
import { VaultService } from '../services/vault.service.js';
import { getDb } from '../config/database.js';

// 确保数据库初始化
beforeAll(() => {
  getDb();
});

/** 创建测试用户并返回 userId */
function createTestUser(db: ReturnType<typeof drizzle>, username: string): string {
  const id = `user-${username}-${Date.now()}`;
  const now = new Date().toISOString();
  db.insert(schema.users).values({
    id,
    username,
    role: 'user',
    masterPasswordHash: 'test-hash',
    masterPasswordSalt: 'test-salt',
    shamirShards: '[]',
    createdAt: now,
    updatedAt: now,
  }).run();
  return id;
}

describe('OrgService - 组织管理', () => {
  const service = new OrgService();
  let db: ReturnType<typeof drizzle>;

  beforeAll(() => {
    db = getDb();
  });

  describe('createOrg', () => {
    it('创建组织后创建者自动成为 owner', async () => {
      const userId = createTestUser(db, `org-creator-${Date.now()}`);
      console.log('[TEST] createOrg: 创建组织 | userId=%s', userId);
      const org = await service.createOrg(userId, '测试组织');

      console.log('[TEST] createOrg: 验证结果 | orgId=%s | role=%s | memberCount=%d', org.id, org.currentUserRole, org.memberCount);
      expect(org.id).toBeDefined();
      expect(org.name).toBe('测试组织');
      expect(org.currentUserRole).toBe('owner');
      expect(org.memberCount).toBe(1);
      expect(org.vaultCount).toBe(0);
    });

    it('创建组织时可设置描述和图标', async () => {
      const userId = createTestUser(db, `org-desc-${Date.now()}`);
      console.log('[TEST] createOrg: 带描述和图标 | userId=%s', userId);
      const org = await service.createOrg(userId, '带描述的组织', '这是描述', '🏢');

      console.log('[TEST] createOrg: 验证描述=%s | 图标=%s', org.description, org.icon);
      expect(org.description).toBe('这是描述');
      expect(org.icon).toBe('🏢');
    });
  });

  describe('listMyOrgs', () => {
    it('只返回用户所属的组织', async () => {
      const user1 = createTestUser(db, `list-user1-${Date.now()}`);
      const user2 = createTestUser(db, `list-user2-${Date.now()}`);

      await service.createOrg(user1, '用户1的组织');
      await service.createOrg(user2, '用户2的组织');

      const user1Orgs = await service.listMyOrgs(user1);
      const user2Orgs = await service.listMyOrgs(user2);

      expect(user1Orgs.every((o) => o.currentUserRole === 'owner')).toBe(true);
      expect(user1Orgs.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('getOrg', () => {
    it('成员可以查看组织详情', async () => {
      const userId = createTestUser(db, `getorg-member-${Date.now()}`);
      const org = await service.createOrg(userId, '可查看的组织');

      const detail = await service.getOrg(org.id, userId);
      expect(detail.name).toBe('可查看的组织');
      expect(detail.currentUserRole).toBe('owner');
    });

    it('非成员无法查看组织详情', async () => {
      const owner = createTestUser(db, `getorg-owner-${Date.now()}`);
      const outsider = createTestUser(db, `getorg-outsider-${Date.now()}`);
      const org = await service.createOrg(owner, '私有组织');

      console.log('[TEST] getOrg: 非成员尝试访问 | orgId=%s | outsiderId=%s', org.id, outsider);
      await expect(service.getOrg(org.id, outsider)).rejects.toThrow('ORG_NOT_MEMBER');
      console.log('[TEST] getOrg: 权限拒绝正确 | 错误码=ORG_NOT_MEMBER');
    });
  });

  describe('updateOrg', () => {
    it('owner 可以更新组织信息', async () => {
      const userId = createTestUser(db, `update-owner-${Date.now()}`);
      const org = await service.createOrg(userId, '旧名称');

      await service.updateOrg(org.id, userId, { name: '新名称' });
      const updated = await service.getOrg(org.id, userId);
      expect(updated.name).toBe('新名称');
    });

    it('普通成员无法更新组织信息', async () => {
      const owner = createTestUser(db, `update-owner2-${Date.now()}`);
      const member = createTestUser(db, `update-member-${Date.now()}`);
      const org = await service.createOrg(owner, '受保护的组织');

      await service.addMember(org.id, owner, member, 'member');

      console.log('[TEST] updateOrg: 普通成员尝试更新 | orgId=%s | memberId=%s | memberRole=member', org.id, member);
      await expect(service.updateOrg(org.id, member, { name: '被篡改' })).rejects.toThrow('ORG_PERMISSION_DENIED');
      console.log('[TEST] updateOrg: 权限拒绝正确 | 错误码=ORG_PERMISSION_DENIED');
    });
  });

  describe('deleteOrg', () => {
    it('只有 owner 可以删除组织', async () => {
      const owner = createTestUser(db, `del-owner-${Date.now()}`);
      const admin = createTestUser(db, `del-admin-${Date.now()}`);
      const org = await service.createOrg(owner, '待删除组织');

      await service.addMember(org.id, owner, admin, 'admin');

      console.log('[TEST] deleteOrg: admin尝试删除 | orgId=%s | adminId=%s', org.id, admin);
      // admin 不能删除
      await expect(service.deleteOrg(org.id, admin)).rejects.toThrow('ORG_PERMISSION_DENIED');
      console.log('[TEST] deleteOrg: admin权限拒绝正确 | 错误码=ORG_PERMISSION_DENIED');

      // owner 可以删除
      console.log('[TEST] deleteOrg: owner执行删除 | orgId=%s', org.id);
      await service.deleteOrg(org.id, owner);
      console.log('[TEST] deleteOrg: owner删除成功');
    });
  });
});

describe('OrgService - 成员管理', () => {
  const service = new OrgService();
  let db: ReturnType<typeof drizzle>;

  beforeAll(() => {
    db = getDb();
  });

  describe('addMember', () => {
    it('owner 可以邀请成员', async () => {
      const owner = createTestUser(db, `add-owner-${Date.now()}`);
      const target = createTestUser(db, `add-target-${Date.now()}`);
      const org = await service.createOrg(owner, '邀请测试');

      await service.addMember(org.id, owner, target, 'member');

      const members = await service.listMembers(org.id, owner);
      expect(members.some((m) => m.userId === target && m.role === 'member')).toBe(true);
    });

    it('admin 可以邀请成员', async () => {
      const owner = createTestUser(db, `add-owner2-${Date.now()}`);
      const admin = createTestUser(db, `add-admin-${Date.now()}`);
      const target = createTestUser(db, `add-target2-${Date.now()}`);
      const org = await service.createOrg(owner, 'Admin邀请测试');

      await service.addMember(org.id, owner, admin, 'admin');
      await service.addMember(org.id, admin, target, 'member');

      const members = await service.listMembers(org.id, owner);
      expect(members.some((m) => m.userId === target)).toBe(true);
    });

    it('普通成员不能邀请', async () => {
      const owner = createTestUser(db, `add-owner3-${Date.now()}`);
      const member = createTestUser(db, `add-member3-${Date.now()}`);
      const target = createTestUser(db, `add-target3-${Date.now()}`);
      const org = await service.createOrg(owner, '权限测试');

      await service.addMember(org.id, owner, member, 'member');

      console.log('[TEST] addMember: 普通成员尝试邀请 | orgId=%s | memberId=%s | targetId=%s', org.id, member, target);
      await expect(service.addMember(org.id, member, target, 'member')).rejects.toThrow('ORG_PERMISSION_DENIED');
      console.log('[TEST] addMember: 权限拒绝正确 | 错误码=ORG_PERMISSION_DENIED');
    });

    it('不能邀请自己', async () => {
      const owner = createTestUser(db, `add-self-${Date.now()}`);
      const org = await service.createOrg(owner, '自邀请测试');

      await expect(service.addMember(org.id, owner, owner, 'member')).rejects.toThrow('ORG_CANNOT_INVITE_SELF');
    });

    it('不能重复邀请已有成员', async () => {
      const owner = createTestUser(db, `add-dup-owner-${Date.now()}`);
      const target = createTestUser(db, `add-dup-target-${Date.now()}`);
      const org = await service.createOrg(owner, '重复邀请测试');

      await service.addMember(org.id, owner, target, 'member');

      await expect(service.addMember(org.id, owner, target, 'member')).rejects.toThrow('ORG_ALREADY_MEMBER');
    });
  });

  describe('updateMemberRole', () => {
    it('只有 owner 可以修改角色', async () => {
      const owner = createTestUser(db, `role-owner-${Date.now()}`);
      const admin = createTestUser(db, `role-admin-${Date.now()}`);
      const member = createTestUser(db, `role-member-${Date.now()}`);
      const org = await service.createOrg(owner, '角色测试');

      await service.addMember(org.id, owner, admin, 'admin');
      await service.addMember(org.id, owner, member, 'member');

      // admin 不能修改角色
      await expect(service.updateMemberRole(org.id, admin, member, 'admin')).rejects.toThrow('ORG_PERMISSION_DENIED');

      // owner 可以修改角色
      await service.updateMemberRole(org.id, owner, member, 'admin');
    });

    it('不能修改 owner 的角色', async () => {
      const owner = createTestUser(db, `role-owner2-${Date.now()}`);
      const org = await service.createOrg(owner, 'Owner角色测试');

      await expect(service.updateMemberRole(org.id, owner, owner, 'admin')).rejects.toThrow('ORG_CANNOT_CHANGE_OWNER');
    });
  });

  describe('removeMember', () => {
    it('owner/admin 可以移除普通成员', async () => {
      const owner = createTestUser(db, `rm-owner-${Date.now()}`);
      const member = createTestUser(db, `rm-member-${Date.now()}`);
      const org = await service.createOrg(owner, '移除测试');

      await service.addMember(org.id, owner, member, 'member');
      await service.removeMember(org.id, owner, member);

      const members = await service.listMembers(org.id, owner);
      expect(members.some((m) => m.userId === member)).toBe(false);
    });

    it('不能移除 owner', async () => {
      const owner = createTestUser(db, `rm-owner2-${Date.now()}`);
      const admin = createTestUser(db, `rm-admin-${Date.now()}`);
      const org = await service.createOrg(owner, 'Owner移除测试');

      await service.addMember(org.id, owner, admin, 'admin');

      await expect(service.removeMember(org.id, admin, owner)).rejects.toThrow('ORG_CANNOT_REMOVE_OWNER');
    });

    it('普通成员不能移除其他人', async () => {
      const owner = createTestUser(db, `rm-owner3-${Date.now()}`);
      const member1 = createTestUser(db, `rm-member1-${Date.now()}`);
      const member2 = createTestUser(db, `rm-member2-${Date.now()}`);
      const org = await service.createOrg(owner, '权限移除测试');

      await service.addMember(org.id, owner, member1, 'member');
      await service.addMember(org.id, owner, member2, 'member');

      await expect(service.removeMember(org.id, member1, member2)).rejects.toThrow('ORG_PERMISSION_DENIED');
    });
  });
});

describe('OrgService - 密码库管理', () => {
  const service = new OrgService();
  let db: ReturnType<typeof drizzle>;

  beforeAll(() => {
    db = getDb();
  });

  describe('createVault', () => {
    it('创建个人密码库（orgId=null）', async () => {
      const userId = createTestUser(db, `vault-personal-${Date.now()}`);
      const vault = await service.createVault(null, userId, '个人密码库');

      expect(vault.orgId).toBeNull();
      expect(vault.name).toBe('个人密码库');
      expect(vault.currentUserPermission).toBe('manage');
    });

    it('owner/admin 可以创建组织密码库', async () => {
      const owner = createTestUser(db, `vault-owner-${Date.now()}`);
      const org = await service.createOrg(owner, '密码库组织');

      const vault = await service.createVault(org.id, owner, '组织密码库');
      expect(vault.orgId).toBe(org.id);
      expect(vault.currentUserPermission).toBe('manage');
    });

    it('普通成员不能创建组织密码库', async () => {
      const owner = createTestUser(db, `vault-owner2-${Date.now()}`);
      const member = createTestUser(db, `vault-member-${Date.now()}`);
      const org = await service.createOrg(owner, '受限组织');

      await service.addMember(org.id, owner, member, 'member');

      console.log('[TEST] createVault: 普通成员尝试创建组织密码库 | orgId=%s | memberId=%s', org.id, member);
      await expect(service.createVault(org.id, member, '非法密码库')).rejects.toThrow('ORG_PERMISSION_DENIED');
      console.log('[TEST] createVault: 权限拒绝正确 | 错误码=ORG_PERMISSION_DENIED');
    });
  });

  describe('listMyVaults', () => {
    it('返回个人密码库和有权限的密码库', async () => {
      const userId = createTestUser(db, `vault-list-${Date.now()}`);
      const personalVault = await service.createVault(null, userId, '我的个人库');

      const vaults = await service.listMyVaults(userId);
      expect(vaults.some((v) => v.id === personalVault.id)).toBe(true);
    });

    it('个人密码库的权限为 manage', async () => {
      const userId = createTestUser(db, `vault-perm-${Date.now()}`);
      await service.createVault(null, userId, '个人库');

      const vaults = await service.listMyVaults(userId);
      const personal = vaults.find((v) => v.orgId === null);
      expect(personal?.currentUserPermission).toBe('manage');
    });
  });

  describe('listOrgVaults', () => {
    it('owner/admin 可以看到所有组织密码库', async () => {
      const owner = createTestUser(db, `orgvault-owner-${Date.now()}`);
      const org = await service.createOrg(owner, '密码库列表组织');
      await service.createVault(org.id, owner, '组织库1');
      await service.createVault(org.id, owner, '组织库2');

      const vaults = await service.listOrgVaults(org.id, owner);
      expect(vaults.length).toBeGreaterThanOrEqual(2);
    });

    it('普通成员只能看到有权限的密码库', async () => {
      const owner = createTestUser(db, `orgvault-owner2-${Date.now()}`);
      const member = createTestUser(db, `orgvault-member-${Date.now()}`);
      const org = await service.createOrg(owner, '受限密码库组织');

      await service.addMember(org.id, owner, member, 'member');
      const vault = await service.createVault(org.id, owner, '受限库');

      // 成员没有直接权限，看不到
      const memberVaults = await service.listOrgVaults(org.id, member);
      expect(memberVaults.some((v) => v.id === vault.id)).toBe(false);

      // 授权后可以看到
      await service.grantVaultPermission(vault.id, owner, member, 'view');
      const afterGrant = await service.listOrgVaults(org.id, member);
      expect(afterGrant.some((v) => v.id === vault.id)).toBe(true);
    });
  });

  describe('deleteVault', () => {
    it('只有 manage 权限可以删除密码库', async () => {
      const owner = createTestUser(db, `delvault-owner-${Date.now()}`);
      const viewer = createTestUser(db, `delvault-viewer-${Date.now()}`);
      const org = await service.createOrg(owner, '删除密码库组织');
      const vault = await service.createVault(org.id, owner, '待删除库');

      await service.addMember(org.id, owner, viewer, 'member');
      await service.grantVaultPermission(vault.id, owner, viewer, 'view');

      // viewer 不能删除
      await expect(service.deleteVault(vault.id, viewer)).rejects.toThrow('VAULT_PERMISSION_DENIED');

      // owner (manage) 可以删除
      await service.deleteVault(vault.id, owner);
    });
  });
});

describe('OrgService - 密码库权限管理', () => {
  const service = new OrgService();
  let db: ReturnType<typeof drizzle>;

  beforeAll(() => {
    db = getDb();
  });

  describe('grantVaultPermission', () => {
    it('manage 权限可以授权他人', async () => {
      const owner = createTestUser(db, `grant-owner-${Date.now()}`);
      const target = createTestUser(db, `grant-target-${Date.now()}`);
      const vault = await service.createVault(null, owner, '授权测试库');

      await service.grantVaultPermission(vault.id, owner, target, 'view');

      const perms = await service.listVaultPermissions(vault.id, owner);
      expect(perms.some((p) => p.userId === target && p.permission === 'view')).toBe(true);
    });

    it('edit 权限不能授权他人', async () => {
      const owner = createTestUser(db, `grant-owner2-${Date.now()}`);
      const editor = createTestUser(db, `grant-editor-${Date.now()}`);
      const target = createTestUser(db, `grant-target2-${Date.now()}`);
      const vault = await service.createVault(null, owner, '编辑授权测试');

      await service.grantVaultPermission(vault.id, owner, editor, 'edit');

      console.log('[TEST] grantVaultPermission: editor尝试授权 | vaultId=%s | editorId=%s | targetId=%s', vault.id, editor, target);
      await expect(service.grantVaultPermission(vault.id, editor, target, 'view')).rejects.toThrow('VAULT_PERMISSION_DENIED');
      console.log('[TEST] grantVaultPermission: 权限拒绝正确 | 错误码=VAULT_PERMISSION_DENIED');
    });
  });

  describe('revokeVaultPermission', () => {
    it('manage 权限可以撤销他人权限', async () => {
      const owner = createTestUser(db, `revoke-owner-${Date.now()}`);
      const target = createTestUser(db, `revoke-target-${Date.now()}`);
      const vault = await service.createVault(null, owner, '撤销测试库');

      await service.grantVaultPermission(vault.id, owner, target, 'view');
      await service.revokeVaultPermission(vault.id, owner, target);

      const perms = await service.listVaultPermissions(vault.id, owner);
      expect(perms.some((p) => p.userId === target)).toBe(false);
    });
  });
});
