import { Response } from 'express';
import { orgService } from '../services/org.service.js';
import type { AuthRequest } from '../middleware/auth.js';

// ===== 组织管理 =====

/** 创建组织 */
export async function createOrg(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { name, description, icon } = req.body;
    if (!name) {
      res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: '组织名称不能为空' } });
      return;
    }
    const result = await orgService.createOrg(req.userId!, name, description, icon);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    const message = (err as Error).message;
    console.error('[OrgController] createOrg error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 获取我的组织列表 */
export async function listMyOrgs(req: AuthRequest, res: Response): Promise<void> {
  try {
    const result = await orgService.listMyOrgs(req.userId!);
    res.json({ success: true, data: result });
  } catch (err) {
    const message = (err as Error).message;
    console.error('[OrgController] listMyOrgs error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 获取组织详情 */
export async function getOrg(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { orgId } = req.params;
    const result = await orgService.getOrg(orgId as string, req.userId!);
    res.json({ success: true, data: result });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'ORG_NOT_FOUND') {
      res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: '组织不存在' } });
      return;
    }
    if (message === 'ORG_NOT_MEMBER') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '你不是该组织成员' } });
      return;
    }
    console.error('[OrgController] getOrg error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 更新组织 */
export async function updateOrg(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { orgId } = req.params;
    const { name, description, icon } = req.body;
    await orgService.updateOrg(orgId as string, req.userId!, { name, description, icon });
    res.json({ success: true });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'ORG_NOT_MEMBER') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '你不是该组织成员' } });
      return;
    }
    if (message === 'ORG_PERMISSION_DENIED') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '权限不足' } });
      return;
    }
    console.error('[OrgController] updateOrg error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 删除组织 */
export async function deleteOrg(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { orgId } = req.params;
    await orgService.deleteOrg(orgId as string, req.userId!);
    res.json({ success: true });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'ORG_NOT_MEMBER') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '你不是该组织成员' } });
      return;
    }
    if (message === 'ORG_PERMISSION_DENIED') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '只有组织所有者才能删除' } });
      return;
    }
    console.error('[OrgController] deleteOrg error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

// ===== 成员管理 =====

/** 获取组织成员列表 */
export async function listMembers(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { orgId } = req.params;
    const result = await orgService.listMembers(orgId as string, req.userId!);
    res.json({ success: true, data: result });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'ORG_NOT_MEMBER') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '你不是该组织成员' } });
      return;
    }
    console.error('[OrgController] listMembers error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 邀请成员 */
export async function addMember(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { orgId } = req.params;
    const { userId, role } = req.body as { userId: string; role: 'owner' | 'admin' | 'member' | 'guest' };
    if (!userId || !role) {
      res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: '缺少用户ID或角色' } });
      return;
    }
    await orgService.addMember(orgId as string, req.userId!, userId, role);
    res.status(201).json({ success: true });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'ORG_PERMISSION_DENIED') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '权限不足' } });
      return;
    }
    if (message === 'ORG_ALREADY_MEMBER') {
      res.status(409).json({ success: false, error: { code: 'CONFLICT', message: '该用户已是组织成员' } });
      return;
    }
    if (message === 'ORG_USER_NOT_FOUND') {
      res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: '用户不存在' } });
      return;
    }
    if (message === 'ORG_CANNOT_INVITE_SELF') {
      res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: '不能邀请自己' } });
      return;
    }
    console.error('[OrgController] addMember error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 更新成员角色 */
export async function updateMemberRole(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { orgId, userId } = req.params;
    const { role } = req.body as { role: 'owner' | 'admin' | 'member' | 'guest' };
    if (!role) {
      res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: '缺少角色' } });
      return;
    }
    await orgService.updateMemberRole(orgId as string, req.userId!, userId as string, role);
    res.json({ success: true });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'ORG_PERMISSION_DENIED') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '只有组织所有者才能修改角色' } });
      return;
    }
    if (message === 'ORG_CANNOT_CHANGE_OWNER') {
      res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: '不能修改所有者角色' } });
      return;
    }
    console.error('[OrgController] updateMemberRole error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 移除成员 */
export async function removeMember(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { orgId, userId } = req.params;
    await orgService.removeMember(orgId as string, req.userId!, userId as string);
    res.json({ success: true });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'ORG_PERMISSION_DENIED') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '权限不足' } });
      return;
    }
    if (message === 'ORG_CANNOT_REMOVE_OWNER') {
      res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: '不能移除组织所有者' } });
      return;
    }
    console.error('[OrgController] removeMember error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

// ===== 密码库管理 =====

/** 创建密码库 */
export async function createVault(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { orgId, name, description, icon } = req.body;
    if (!name) {
      res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: '密码库名称不能为空' } });
      return;
    }
    const result = await orgService.createVault(orgId ?? null, req.userId!, name, description, icon);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'ORG_PERMISSION_DENIED') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '权限不足' } });
      return;
    }
    console.error('[OrgController] createVault error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 获取我的密码库列表 */
export async function listMyVaults(req: AuthRequest, res: Response): Promise<void> {
  try {
    const result = await orgService.listMyVaults(req.userId!);
    res.json({ success: true, data: result });
  } catch (err) {
    const message = (err as Error).message;
    console.error('[OrgController] listMyVaults error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 获取组织密码库列表 */
export async function listOrgVaults(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { orgId } = req.params;
    const result = await orgService.listOrgVaults(orgId as string, req.userId!);
    res.json({ success: true, data: result });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'ORG_NOT_MEMBER') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '你不是该组织成员' } });
      return;
    }
    console.error('[OrgController] listOrgVaults error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 更新密码库 */
export async function updateVault(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { vaultId } = req.params;
    const { name, description, icon } = req.body;
    await orgService.updateVault(vaultId as string, req.userId!, { name, description, icon });
    res.json({ success: true });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'VAULT_PERMISSION_DENIED') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '权限不足' } });
      return;
    }
    console.error('[OrgController] updateVault error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 删除密码库 */
export async function deleteVault(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { vaultId } = req.params;
    await orgService.deleteVault(vaultId as string, req.userId!);
    res.json({ success: true });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'VAULT_PERMISSION_DENIED') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '权限不足' } });
      return;
    }
    console.error('[OrgController] deleteVault error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

// ===== 密码库权限管理 =====

/** 获取密码库权限列表 */
export async function listVaultPermissions(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { vaultId } = req.params;
    const result = await orgService.listVaultPermissions(vaultId as string, req.userId!);
    res.json({ success: true, data: result });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'VAULT_PERMISSION_DENIED') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '权限不足' } });
      return;
    }
    console.error('[OrgController] listVaultPermissions error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 授予密码库权限 */
export async function grantVaultPermission(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { vaultId } = req.params;
    const { userId, permission } = req.body as { userId: string; permission: 'manage' | 'edit' | 'view' | 'deny' };
    if (!userId || !permission) {
      res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: '缺少用户ID或权限' } });
      return;
    }
    await orgService.grantVaultPermission(vaultId as string, req.userId!, userId, permission);
    res.json({ success: true });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'VAULT_PERMISSION_DENIED') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '权限不足' } });
      return;
    }
    console.error('[OrgController] grantVaultPermission error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}

/** 撤销密码库权限 */
export async function revokeVaultPermission(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { vaultId, userId } = req.params;
    await orgService.revokeVaultPermission(vaultId as string, req.userId!, userId as string);
    res.json({ success: true });
  } catch (err) {
    const message = (err as Error).message;
    if (message === 'VAULT_PERMISSION_DENIED') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '权限不足' } });
      return;
    }
    console.error('[OrgController] revokeVaultPermission error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message } });
  }
}
