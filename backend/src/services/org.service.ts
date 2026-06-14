import { getDb } from '../config/database.js';
import { organizations, orgMembers, vaults, vaultPermissions, users } from '../models/schema.js';
import { eq, and, sql, isNull } from 'drizzle-orm';
import { generateId } from '../config/jwt.js';
import { randomBytes, createCipheriv } from 'node:crypto';

// 服务器端 vault key 加密密钥（与 vault.service.ts 保持一致）
const VAULT_KEY_ENCRYPTION_KEY = process.env.VAULT_KEY_ENCRYPTION_KEY || '0000000000000000000000000000000000000000000000000000000000000000';

function encryptVaultKeyWithServerKey(vaultKey: string): string {
  const key = Buffer.from(VAULT_KEY_ENCRYPTION_KEY, 'hex');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(vaultKey, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

// ===== 类型定义 =====

export interface OrgInfo {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  vaultCount: number;
  currentUserRole: string;
}

export interface OrgMemberInfo {
  id: string;
  userId: string;
  username: string;
  role: string;
  joinedAt: string;
}

export interface VaultInfo {
  id: string;
  orgId: string | null;
  name: string;
  description: string | null;
  icon: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  currentUserPermission: string | null;
}

export interface VaultPermissionInfo {
  id: string;
  vaultId: string;
  userId: string;
  username: string;
  permission: string;
  grantedBy: string;
  createdAt: string;
}

// ===== 组织服务 =====

export class OrgService {
  /** 创建组织 */
  async createOrg(userId: string, name: string, description?: string, icon?: string): Promise<OrgInfo> {
    console.info('[OrgService] createOrg: userId=%s, name=%s', userId, name);
    const db = getDb();
    const id = generateId();
    const now = new Date().toISOString();

    db.insert(organizations).values({
      id,
      name,
      description: description ?? null,
      icon: icon ?? null,
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    }).run();

    // 创建者自动成为 owner
    const memberId = generateId();
    db.insert(orgMembers).values({
      id: memberId,
      orgId: id,
      userId,
      role: 'owner',
      joinedAt: now,
    }).run();

    console.info('[OrgService] createOrg: 完成, orgId=%s', id);
    return {
      id,
      name,
      description: description ?? null,
      icon: icon ?? null,
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
      memberCount: 1,
      vaultCount: 0,
      currentUserRole: 'owner',
    };
  }

  /** 获取用户所属的组织列表 */
  async listMyOrgs(userId: string): Promise<OrgInfo[]> {
    console.info('[OrgService] listMyOrgs: userId=%s', userId);
    const db = getDb();

    const memberRows = db.select({
      orgId: orgMembers.orgId,
      role: orgMembers.role,
    }).from(orgMembers).where(eq(orgMembers.userId, userId)).all();

    console.info('[OrgService] listMyOrgs: 查询到 %d 个组织成员关系', memberRows.length);

    const result: OrgInfo[] = [];
    for (const member of memberRows) {
      const org = db.select().from(organizations).where(eq(organizations.id, member.orgId)).limit(1).get();
      if (!org) continue;

      const memberCountRow = db.select({ count: sql<number>`count(*)` }).from(orgMembers)
        .where(eq(orgMembers.orgId, org.id)).get();
      const vaultCountRow = db.select({ count: sql<number>`count(*)` }).from(vaults)
        .where(eq(vaults.orgId, org.id)).get();

      result.push({
        id: org.id,
        name: org.name,
        description: org.description,
        icon: org.icon,
        createdBy: org.createdBy,
        createdAt: org.createdAt,
        updatedAt: org.updatedAt,
        memberCount: memberCountRow?.count ?? 0,
        vaultCount: vaultCountRow?.count ?? 0,
        currentUserRole: member.role,
      });
    }

    return result;
  }

  /** 获取组织详情 */
  async getOrg(orgId: string, userId: string): Promise<OrgInfo> {
    console.info('[OrgService] getOrg: orgId=%s, userId=%s', orgId, userId);
    const db = getDb();

    const org = db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1).get();
    if (!org) throw new Error('ORG_NOT_FOUND');
    console.info('[OrgService] getOrg: 组织存在, name=%s', org.name);

    const member = db.select({ role: orgMembers.role }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId))).limit(1).get();
    if (!member) throw new Error('ORG_NOT_MEMBER');

    const memberCountRow = db.select({ count: sql<number>`count(*)` }).from(orgMembers)
      .where(eq(orgMembers.orgId, orgId)).get();
    const vaultCountRow = db.select({ count: sql<number>`count(*)` }).from(vaults)
      .where(eq(vaults.orgId, orgId)).get();

    return {
      id: org.id,
      name: org.name,
      description: org.description,
      icon: org.icon,
      createdBy: org.createdBy,
      createdAt: org.createdAt,
      updatedAt: org.updatedAt,
      memberCount: memberCountRow?.count ?? 0,
      vaultCount: vaultCountRow?.count ?? 0,
      currentUserRole: member.role,
    };
  }

  /** 更新组织信息 */
  async updateOrg(orgId: string, userId: string, data: { name?: string; description?: string; icon?: string }): Promise<void> {
    console.info('[OrgService] updateOrg: orgId=%s, userId=%s', orgId, userId);
    const db = getDb();

    // 验证权限：owner 或 admin 才能修改
    const member = db.select({ role: orgMembers.role }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId))).limit(1).get();
    if (!member) throw new Error('ORG_NOT_MEMBER');
    console.info('[OrgService] updateOrg: 用户角色=%s', member.role);
    if (member.role !== 'owner' && member.role !== 'admin') throw new Error('ORG_PERMISSION_DENIED');

    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (data.name !== undefined) updates.name = data.name;
    if (data.description !== undefined) updates.description = data.description;
    if (data.icon !== undefined) updates.icon = data.icon;

    db.update(organizations).set(updates).where(eq(organizations.id, orgId)).run();
    console.info('[OrgService] updateOrg: 完成');
  }

  /** 删除组织 */
  async deleteOrg(orgId: string, userId: string): Promise<void> {
    console.info('[OrgService] deleteOrg: orgId=%s, userId=%s', orgId, userId);
    const db = getDb();

    const member = db.select({ role: orgMembers.role }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId))).limit(1).get();
    if (!member) throw new Error('ORG_NOT_MEMBER');
    console.info('[OrgService] deleteOrg: 用户角色=%s', member.role);
    if (member.role !== 'owner') throw new Error('ORG_PERMISSION_DENIED');

    db.delete(organizations).where(eq(organizations.id, orgId)).run();
    console.info('[OrgService] deleteOrg: 完成');
  }

  // ===== 成员管理 =====

  /** 获取组织成员列表 */
  async listMembers(orgId: string, userId: string): Promise<OrgMemberInfo[]> {
    console.info('[OrgService] listMembers: orgId=%s', orgId);
    const db = getDb();

    // 验证是否为成员
    const member = db.select({ role: orgMembers.role }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId))).limit(1).get();
    if (!member) throw new Error('ORG_NOT_MEMBER');

    const members = db.select({
      id: orgMembers.id,
      userId: orgMembers.userId,
      role: orgMembers.role,
      joinedAt: orgMembers.joinedAt,
    }).from(orgMembers).where(eq(orgMembers.orgId, orgId)).all();

    const result: OrgMemberInfo[] = [];
    for (const m of members) {
      const user = db.select({ username: users.username }).from(users).where(eq(users.id, m.userId)).limit(1).get();
      result.push({
        id: m.id,
        userId: m.userId,
        username: user?.username ?? '',
        role: m.role,
        joinedAt: m.joinedAt,
      });
    }

    return result;
  }

  /** 邀请成员加入组织 */
  async addMember(orgId: string, operatorUserId: string, targetUserId: string, role: 'owner' | 'admin' | 'member' | 'guest'): Promise<void> {
    console.info('[OrgService] addMember: orgId=%s, operator=%s, target=%s, role=%s', orgId, operatorUserId, targetUserId, role);
    const db = getDb();

    // 验证操作者权限
    const operator = db.select({ role: orgMembers.role }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, operatorUserId))).limit(1).get();
    if (!operator) throw new Error('ORG_NOT_MEMBER');
    console.info('[OrgService] addMember: 操作者角色=%s', operator.role);
    if (operator.role !== 'owner' && operator.role !== 'admin') throw new Error('ORG_PERMISSION_DENIED');

    // 不能邀请自己
    if (operatorUserId === targetUserId) throw new Error('ORG_CANNOT_INVITE_SELF');

    // 检查目标用户是否存在
    const targetUser = db.select({ id: users.id }).from(users).where(eq(users.id, targetUserId)).limit(1).get();
    if (!targetUser) throw new Error('ORG_USER_NOT_FOUND');

    // 检查是否已是成员
    const existing = db.select({ id: orgMembers.id }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, targetUserId))).limit(1).get();
    if (existing) throw new Error('ORG_ALREADY_MEMBER');

    const id = generateId();
    db.insert(orgMembers).values({
      id,
      orgId,
      userId: targetUserId,
      role,
      joinedAt: new Date().toISOString(),
    }).run();

    console.info('[OrgService] addMember: 完成');
  }

  /** 更新成员角色 */
  async updateMemberRole(orgId: string, operatorUserId: string, targetUserId: string, newRole: 'owner' | 'admin' | 'member' | 'guest'): Promise<void> {
    console.info('[OrgService] updateMemberRole: orgId=%s, operator=%s, target=%s, newRole=%s', orgId, operatorUserId, targetUserId, newRole);
    const db = getDb();

    const operator = db.select({ role: orgMembers.role }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, operatorUserId))).limit(1).get();
    if (!operator) throw new Error('ORG_NOT_MEMBER');
    if (operator.role !== 'owner') throw new Error('ORG_PERMISSION_DENIED');

    // 不能修改 owner 的角色
    const target = db.select({ role: orgMembers.role }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, targetUserId))).limit(1).get();
    if (!target) throw new Error('ORG_MEMBER_NOT_FOUND');
    if (target.role === 'owner') throw new Error('ORG_CANNOT_CHANGE_OWNER');

    db.update(orgMembers).set({ role: newRole })
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, targetUserId))).run();

    console.info('[OrgService] updateMemberRole: 完成');
  }

  /** 移除成员 */
  async removeMember(orgId: string, operatorUserId: string, targetUserId: string): Promise<void> {
    console.info('[OrgService] removeMember: orgId=%s, operator=%s, target=%s', orgId, operatorUserId, targetUserId);
    const db = getDb();

    const operator = db.select({ role: orgMembers.role }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, operatorUserId))).limit(1).get();
    if (!operator) throw new Error('ORG_NOT_MEMBER');
    console.info('[OrgService] removeMember: 操作者角色=%s', operator.role);
    if (operator.role !== 'owner' && operator.role !== 'admin') throw new Error('ORG_PERMISSION_DENIED');

    // 不能移除 owner
    const target = db.select({ role: orgMembers.role }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, targetUserId))).limit(1).get();
    if (!target) throw new Error('ORG_MEMBER_NOT_FOUND');
    if (target.role === 'owner') throw new Error('ORG_CANNOT_REMOVE_OWNER');

    db.delete(orgMembers).where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, targetUserId))).run();

    console.info('[OrgService] removeMember: 完成');
  }

  // ===== 密码库管理 =====

  /** 创建密码库 */
  async createVault(orgId: string | null, userId: string, name: string, description?: string, icon?: string): Promise<VaultInfo> {
    console.info('[OrgService] createVault: orgId=%s, userId=%s, name=%s', orgId, userId, name);
    const db = getDb();
    const id = generateId();
    const now = new Date().toISOString();

    // 如果是组织密码库，验证权限
    if (orgId) {
      console.info('[OrgService] createVault: 创建组织密码库, orgId=%s', orgId);
      const member = db.select({ role: orgMembers.role }).from(orgMembers)
        .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId))).limit(1).get();
      if (!member) throw new Error('ORG_NOT_MEMBER');
      console.info('[OrgService] createVault: 用户角色=%s', member.role);
      if (member.role !== 'owner' && member.role !== 'admin') throw new Error('ORG_PERMISSION_DENIED');
    } else {
      console.info('[OrgService] createVault: 创建个人密码库');
    }

    // 生成 vault key 并用服务器密钥加密
    const vaultKey = randomBytes(32).toString('base64');
    const vaultKeyEncrypted = encryptVaultKeyWithServerKey(vaultKey);
    console.info('[OrgService] createVault: 已生成并加密 vault key');

    db.insert(vaults).values({
      id,
      orgId: orgId ?? null,
      name,
      description: description ?? null,
      icon: icon ?? null,
      createdBy: userId,
      vaultKeyEncrypted: vaultKeyEncrypted,
      createdAt: now,
      updatedAt: now,
    }).run();

    // 创建者自动获得 manage 权限
    const permId = generateId();
    db.insert(vaultPermissions).values({
      id: permId,
      vaultId: id,
      userId,
      permission: 'manage',
      grantedBy: userId,
      createdAt: now,
    }).run();

    console.info('[OrgService] createVault: 完成, vaultId=%s', id);
    return {
      id,
      orgId: orgId ?? null,
      name,
      description: description ?? null,
      icon: icon ?? null,
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
      currentUserPermission: 'manage',
    };
  }

  /** 获取用户可访问的密码库列表 */
  async listMyVaults(userId: string): Promise<VaultInfo[]> {
    console.info('[OrgService] listMyVaults: userId=%s', userId);
    const db = getDb();

    // 1. 通过权限表获取用户有权限的密码库
    const permRows = db.select({
      vaultId: vaultPermissions.vaultId,
      permission: vaultPermissions.permission,
    }).from(vaultPermissions).where(eq(vaultPermissions.userId, userId)).all();

    const seenVaultIds = new Set<string>();
    const result: VaultInfo[] = [];

    // 添加有明确权限的密码库
    for (const perm of permRows) {
      const vault = db.select().from(vaults).where(eq(vaults.id, perm.vaultId)).limit(1).get();
      if (!vault) continue;
      seenVaultIds.add(vault.id);

      result.push({
        id: vault.id,
        orgId: vault.orgId,
        name: vault.name,
        description: vault.description,
        icon: vault.icon,
        createdBy: vault.createdBy,
        createdAt: vault.createdAt,
        updatedAt: vault.updatedAt,
        currentUserPermission: perm.permission,
      });
    }

    // 2. 补充查询用户自己创建的个人密码库（orgId=null）
    // 个人密码库总是属于创建者，即使权限表中没有记录也应该可见
    const personalVaults = db.select().from(vaults)
      .where(and(eq(vaults.createdBy, userId), isNull(vaults.orgId))).all();

    for (const vault of personalVaults) {
      if (seenVaultIds.has(vault.id)) continue; // 避免重复

      result.push({
        id: vault.id,
        orgId: vault.orgId,
        name: vault.name,
        description: vault.description,
        icon: vault.icon,
        createdBy: vault.createdBy,
        createdAt: vault.createdAt,
        updatedAt: vault.updatedAt,
        currentUserPermission: 'manage', // 创建者对个人密码库拥有完整权限
      });
    }

    console.info('[OrgService] listMyVaults: 返回 %d 个密码库', result.length);
    return result;
  }

  /** 获取组织下的密码库列表 */
  async listOrgVaults(orgId: string, userId: string): Promise<VaultInfo[]> {
    console.info('[OrgService] listOrgVaults: orgId=%s, userId=%s', orgId, userId);
    const db = getDb();

    // 验证是否为组织成员
    const member = db.select({ role: orgMembers.role }).from(orgMembers)
      .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId))).limit(1).get();
    if (!member) throw new Error('ORG_NOT_MEMBER');
    console.info('[OrgService] listOrgVaults: 用户角色=%s', member.role);

    const vaultRows = db.select().from(vaults).where(eq(vaults.orgId, orgId)).all();
    console.info('[OrgService] listOrgVaults: 查询到 %d 个密码库', vaultRows.length);

    const result: VaultInfo[] = [];
    for (const vault of vaultRows) {
      const perm = db.select({ permission: vaultPermissions.permission }).from(vaultPermissions)
        .where(and(eq(vaultPermissions.vaultId, vault.id), eq(vaultPermissions.userId, userId))).limit(1).get();

      // owner/admin 可以看到所有密码库，普通成员只能看到有权限的
      if (member.role === 'owner' || member.role === 'admin' || perm) {
        result.push({
          id: vault.id,
          orgId: vault.orgId,
          name: vault.name,
          description: vault.description,
          icon: vault.icon,
          createdBy: vault.createdBy,
          createdAt: vault.createdAt,
          updatedAt: vault.updatedAt,
          currentUserPermission: perm?.permission ?? (member.role === 'owner' || member.role === 'admin' ? 'manage' : null),
        });
      }
    }

    return result;
  }

  /** 更新密码库信息 */
  async updateVault(vaultId: string, userId: string, data: { name?: string; description?: string; icon?: string }): Promise<void> {
    console.info('[OrgService] updateVault: vaultId=%s, userId=%s', vaultId, userId);
    const db = getDb();

    // 验证权限
    const perm = await this.getUserVaultPermission(vaultId, userId);
    if (perm !== 'manage' && perm !== 'edit') throw new Error('VAULT_PERMISSION_DENIED');

    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (data.name !== undefined) updates.name = data.name;
    if (data.description !== undefined) updates.description = data.description;
    if (data.icon !== undefined) updates.icon = data.icon;

    db.update(vaults).set(updates).where(eq(vaults.id, vaultId)).run();
    console.info('[OrgService] updateVault: 完成');
  }

  /** 删除密码库 */
  async deleteVault(vaultId: string, userId: string): Promise<void> {
    console.info('[OrgService] deleteVault: vaultId=%s, userId=%s', vaultId, userId);
    const db = getDb();

    const perm = await this.getUserVaultPermission(vaultId, userId);
    if (perm !== 'manage') throw new Error('VAULT_PERMISSION_DENIED');

    db.delete(vaults).where(eq(vaults.id, vaultId)).run();
    console.info('[OrgService] deleteVault: 完成');
  }

  // ===== 密码库权限管理 =====

  /** 获取密码库权限列表 */
  async listVaultPermissions(vaultId: string, userId: string): Promise<VaultPermissionInfo[]> {
    console.info('[OrgService] listVaultPermissions: vaultId=%s, userId=%s', vaultId, userId);
    const db = getDb();

    const perm = await this.getUserVaultPermission(vaultId, userId);
    if (!perm) throw new Error('VAULT_PERMISSION_DENIED');

    const perms = db.select().from(vaultPermissions).where(eq(vaultPermissions.vaultId, vaultId)).all();

    const result: VaultPermissionInfo[] = [];
    for (const p of perms) {
      const user = db.select({ username: users.username }).from(users).where(eq(users.id, p.userId)).limit(1).get();
      result.push({
        id: p.id,
        vaultId: p.vaultId,
        userId: p.userId,
        username: user?.username ?? '',
        permission: p.permission,
        grantedBy: p.grantedBy,
        createdAt: p.createdAt,
      });
    }

    return result;
  }

  /** 授予密码库权限 */
  async grantVaultPermission(vaultId: string, operatorUserId: string, targetUserId: string, permission: 'manage' | 'edit' | 'view' | 'deny'): Promise<void> {
    console.info('[OrgService] grantVaultPermission: vaultId=%s, operator=%s, target=%s, perm=%s', vaultId, operatorUserId, targetUserId, permission);
    const db = getDb();

    const operatorPerm = await this.getUserVaultPermission(vaultId, operatorUserId);
    console.info('[OrgService] grantVaultPermission: 操作者权限=%s', operatorPerm);
    if (operatorPerm !== 'manage') throw new Error('VAULT_PERMISSION_DENIED');

    // 检查目标用户是否存在
    const targetUser = db.select({ id: users.id }).from(users).where(eq(users.id, targetUserId)).limit(1).get();
    if (!targetUser) throw new Error('ORG_USER_NOT_FOUND');

    // 检查是否已有权限
    const existing = db.select({ id: vaultPermissions.id }).from(vaultPermissions)
      .where(and(eq(vaultPermissions.vaultId, vaultId), eq(vaultPermissions.userId, targetUserId))).limit(1).get();

    if (existing) {
      // 更新权限
      console.info('[OrgService] grantVaultPermission: 更新已有权限, permId=%s', existing.id);
      db.update(vaultPermissions).set({ permission })
        .where(eq(vaultPermissions.id, existing.id)).run();
    } else {
      console.info('[OrgService] grantVaultPermission: 新增权限记录');
      const id = generateId();
      db.insert(vaultPermissions).values({
        id,
        vaultId,
        userId: targetUserId,
        permission,
        grantedBy: operatorUserId,
        createdAt: new Date().toISOString(),
      }).run();
    }

    console.info('[OrgService] grantVaultPermission: 完成');
  }

  /** 撤销密码库权限 */
  async revokeVaultPermission(vaultId: string, operatorUserId: string, targetUserId: string): Promise<void> {
    console.info('[OrgService] revokeVaultPermission: vaultId=%s, operator=%s, target=%s', vaultId, operatorUserId, targetUserId);
    const db = getDb();

    const operatorPerm = await this.getUserVaultPermission(vaultId, operatorUserId);
    console.info('[OrgService] revokeVaultPermission: 操作者权限=%s', operatorPerm);
    if (operatorPerm !== 'manage') throw new Error('VAULT_PERMISSION_DENIED');

    db.delete(vaultPermissions)
      .where(and(eq(vaultPermissions.vaultId, vaultId), eq(vaultPermissions.userId, targetUserId))).run();

    console.info('[OrgService] revokeVaultPermission: 完成');
  }

  /** 获取用户对密码库的权限 */
  private async getUserVaultPermission(vaultId: string, userId: string): Promise<string | null> {
    console.info('[OrgService] getUserVaultPermission: vaultId=%s, userId=%s', vaultId, userId);
    const db = getDb();

    // 先检查直接权限
    const perm = db.select({ permission: vaultPermissions.permission }).from(vaultPermissions)
      .where(and(eq(vaultPermissions.vaultId, vaultId), eq(vaultPermissions.userId, userId))).limit(1).get();
    if (perm) {
      console.info('[OrgService] getUserVaultPermission: 找到直接权限=%s', perm.permission);
      return perm.permission;
    }

    // 如果密码库属于组织，检查组织角色
    const vault = db.select({ orgId: vaults.orgId }).from(vaults).where(eq(vaults.id, vaultId)).limit(1).get();
    if (vault?.orgId) {
      console.info('[OrgService] getUserVaultPermission: 检查组织角色, orgId=%s', vault.orgId);
      const orgMember = db.select({ role: orgMembers.role }).from(orgMembers)
        .where(and(eq(orgMembers.orgId, vault.orgId), eq(orgMembers.userId, userId))).limit(1).get();
      if (orgMember?.role === 'owner' || orgMember?.role === 'admin') {
        console.info('[OrgService] getUserVaultPermission: 通过组织角色获得manage权限, role=%s', orgMember.role);
        return 'manage';
      }
    }

    console.info('[OrgService] getUserVaultPermission: 无权限');
    return null;
  }
}

export const orgService = new OrgService();
