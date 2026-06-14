import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import { requireVaultPermission } from '../middleware/vaultPermission.js';
import {
  createOrg, listMyOrgs, getOrg, updateOrg, deleteOrg,
  listMembers, addMember, updateMemberRole, removeMember,
  createVault, listMyVaults, listOrgVaults, updateVault, deleteVault,
  listVaultPermissions, grantVaultPermission, revokeVaultPermission,
} from '../controllers/org.controller.js';

export const orgRouter = Router();

orgRouter.use(authMiddleware);

// 组织管理
orgRouter.post('/', createOrg);
orgRouter.get('/', listMyOrgs);

// 密码库管理（必须在 /:orgId 之前，否则 "vaults" 会被当作 orgId 匹配）
orgRouter.post('/vaults', createVault);
orgRouter.get('/vaults', listMyVaults);
orgRouter.put('/vaults/:vaultId', requireVaultPermission('manage'), updateVault);
orgRouter.delete('/vaults/:vaultId', requireVaultPermission('manage'), deleteVault);

// 密码库权限管理（需要 manage 权限）
orgRouter.get('/vaults/:vaultId/permissions', requireVaultPermission('manage'), listVaultPermissions);
orgRouter.post('/vaults/:vaultId/permissions', requireVaultPermission('manage'), grantVaultPermission);
orgRouter.delete('/vaults/:vaultId/permissions/:userId', requireVaultPermission('manage'), revokeVaultPermission);

// 组织详情/更新/删除（动态参数路由放在最后）
orgRouter.get('/:orgId', getOrg);
orgRouter.put('/:orgId', updateOrg);
orgRouter.delete('/:orgId', deleteOrg);

// 成员管理
orgRouter.get('/:orgId/members', listMembers);
orgRouter.post('/:orgId/members', addMember);
orgRouter.put('/:orgId/members/:userId/role', updateMemberRole);
orgRouter.delete('/:orgId/members/:userId', removeMember);

// 组织下的密码库
orgRouter.get('/:orgId/vaults', listOrgVaults);
