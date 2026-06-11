import { Response, NextFunction } from 'express';
import { getDb } from '../config/database.js';
import { vaultPermissions, vaults, orgMembers } from '../models/schema.js';
import { eq, and } from 'drizzle-orm';
import type { AuthRequest } from './auth.js';

type PermissionLevel = 'manage' | 'edit' | 'view' | 'deny';

const PERMISSION_HIERARCHY: Record<PermissionLevel, number> = {
  manage: 4,
  edit: 3,
  view: 2,
  deny: 0,
};

/**
 * 密码库权限检查中间件
 * @param requiredPermission 所需的最低权限级别
 * @param vaultIdParam vaultId 在 req.params 中的参数名，默认 'vaultId'
 */
export function requireVaultPermission(requiredPermission: PermissionLevel, vaultIdParam = 'vaultId') {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.userId;
      if (!userId) {
        res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: '未认证' } });
        return;
      }

      const vaultId = req.params[vaultIdParam] as string;
      if (!vaultId) {
        res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: '缺少密码库ID' } });
        return;
      }

      const db = getDb();

      // 1. 检查直接权限
      const directPerm = db.select({ permission: vaultPermissions.permission }).from(vaultPermissions)
        .where(and(eq(vaultPermissions.vaultId, vaultId), eq(vaultPermissions.userId, userId)))
        .limit(1).get();

      if (directPerm) {
        const userLevel = PERMISSION_HIERARCHY[directPerm.permission as PermissionLevel] ?? 0;
        const requiredLevel = PERMISSION_HIERARCHY[requiredPermission];
        if (userLevel >= requiredLevel) {
          // 将权限信息附加到请求上，供后续使用
          (req as AuthRequest & { vaultPermission: string }).vaultPermission = directPerm.permission;
          next();
          return;
        }
      }

      // 2. 检查组织角色继承的权限
      const vault = db.select({ orgId: vaults.orgId }).from(vaults)
        .where(eq(vaults.id, vaultId)).limit(1).get();

      if (vault?.orgId) {
        const orgMember = db.select({ role: orgMembers.role }).from(orgMembers)
          .where(and(eq(orgMembers.orgId, vault.orgId), eq(orgMembers.userId, userId)))
          .limit(1).get();

        if (orgMember) {
          // owner/admin 自动拥有 manage 权限
          if (orgMember.role === 'owner' || orgMember.role === 'admin') {
            (req as AuthRequest & { vaultPermission: string }).vaultPermission = 'manage';
            next();
            return;
          }
        }
      }

      console.warn('[VaultPermission] 权限不足: userId=%s, vaultId=%s, required=%s', userId, vaultId, requiredPermission);
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '权限不足' } });
    } catch (err) {
      console.error('[VaultPermission] 检查权限异常:', (err as Error).message);
      res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '权限检查失败' } });
    }
  };
}
