import type { Response } from 'express';
import { vaultService } from '../services/vault.service.js';
import { auditService } from '../services/audit.service.js';
import { getClientIp, getUserAgent } from '../utils/request.js';
import type { AuthRequest } from '../middleware/auth.js';

export async function listItems(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { page, limit, search, tag, folderId, vaultId, masterPassword } = req.query;
    const result = await vaultService.list(req.userId!, {
      page: page ? parseInt(page as string) : 1,
      limit: limit ? parseInt(limit as string) : 20,
      search: search as string,
      tag: tag as string,
      folderId: folderId as string,
      vaultId: vaultId as string,
      masterPassword: masterPassword as string | undefined,
    });

    res.json({ success: true, data: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'VAULT_PERMISSION_DENIED') {
      res.status(403).json({
        success: false,
        error: { code: 'VAULT_PERMISSION_DENIED', message: '无权访问该密码库' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to list items' },
    });
  }
}

export async function createItem(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { title, username, password, url, notes, tags, folderId, vaultId, expiresAt } = req.body;
    const { masterPassword } = req.body;

    console.info('[Vault-Controller] createItem() | title=%s | vaultId=%s | tags=%s | hasFolder=%s | expiresAt=%s',
      title?.substring(0, 20), vaultId ?? 'personal', JSON.stringify(tags), !!folderId, expiresAt ?? '-');

    if (!masterPassword) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Master password is required for encryption' },
      });
      return;
    }

    const result = await vaultService.create(req.userId!, masterPassword, {
      title,
      username,
      password,
      url,
      notes,
      tags,
      folderId,
      vaultId,
      expiresAt,
    });

    await auditService.log(req.userId!, 'CREATE_ITEM', {
      resourceType: 'vault_item',
      resourceId: result.id,
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    res.status(201).json({
      success: true,
      data: { id: result.id, createdAt: new Date().toISOString() },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'VAULT_PERMISSION_DENIED') {
      res.status(403).json({
        success: false,
        error: { code: 'VAULT_PERMISSION_DENIED', message: '无权在该密码库中创建密码项' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: `Failed to create item: ${msg}` },
    });
  }
}

export async function getItem(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const masterPassword = req.query.masterPassword as string | undefined;

    if (!masterPassword) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Master password is required' },
      });
      return;
    }

    const item = await vaultService.getDecrypted(id, req.userId!, masterPassword);
    res.json({ success: true, data: item });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'VAULT_NOT_FOUND') {
      res.status(404).json({
        success: false,
        error: { code: 'VAULT_NOT_FOUND', message: 'Item not found' },
      });
      return;
    }
    if (message === 'VAULT_PERMISSION_DENIED') {
      res.status(403).json({
        success: false,
        error: { code: 'VAULT_PERMISSION_DENIED', message: '无权访问该密码项' },
      });
      return;
    }
    if (message === 'VAULT_DECRYPT_FAILED') {
      res.status(400).json({
        success: false,
        error: { code: 'VAULT_DECRYPT_FAILED', message: 'Decryption failed - wrong master password?' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to get item' },
    });
  }
}

export async function updateItem(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const { masterPassword, ...updates } = req.body;

    if (!masterPassword) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Master password is required' },
      });
      return;
    }

    await vaultService.update(id, req.userId!, masterPassword, updates);

    await auditService.log(req.userId!, 'UPDATE_ITEM', {
      resourceType: 'vault_item',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    res.json({ success: true, data: { updatedAt: new Date().toISOString() } });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'VAULT_NOT_FOUND') {
      res.status(404).json({
        success: false,
        error: { code: 'VAULT_NOT_FOUND', message: 'Item not found' },
      });
      return;
    }
    if (message === 'VAULT_PERMISSION_DENIED') {
      res.status(403).json({
        success: false,
        error: { code: 'VAULT_PERMISSION_DENIED', message: '无权编辑该密码项' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to update item' },
    });
  }
}

export async function deleteItem(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await vaultService.delete(id, req.userId!);

    await auditService.log(req.userId!, 'DELETE_ITEM', {
      resourceType: 'vault_item',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    res.json({ success: true, data: { message: 'Item deleted' } });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'VAULT_NOT_FOUND') {
      res.status(404).json({
        success: false,
        error: { code: 'VAULT_NOT_FOUND', message: 'Item not found' },
      });
      return;
    }
    if (message === 'VAULT_PERMISSION_DENIED') {
      res.status(403).json({
        success: false,
        error: { code: 'VAULT_PERMISSION_DENIED', message: '无权删除该密码项，需要管理权限' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to delete item' },
    });
  }
}

export async function getTags(req: AuthRequest, res: Response): Promise<void> {
  try {
    const tags = await vaultService.getTags(req.userId!);
    res.json({ success: true, data: tags });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to get tags' },
    });
  }
}

export async function searchByUrl(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { url, masterPassword } = req.query;

    if (!url || typeof url !== 'string') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'URL parameter is required' },
      });
      return;
    }

    if (!masterPassword || typeof masterPassword !== 'string') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Master password is required' },
      });
      return;
    }

    console.log('[Vault-Controller] 扩展搜索: userId=%s, url=%s', req.userId, url);
    const items = await vaultService.searchByUrl(req.userId!, masterPassword, url);
    res.json({ success: true, data: items });
  } catch (err) {
    console.error('[Vault-Controller] 扩展搜索失败:', err);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Search failed' },
    });
  }
}

export async function getExpiring(req: AuthRequest, res: Response): Promise<void> {
  try {
    const daysAhead = req.query.daysAhead
      ? parseInt(req.query.daysAhead as string)
      : 30;

    console.log('[Vault-Controller] 查询过期提醒: userId=%s, daysAhead=%d', req.userId, daysAhead);

    const items = await vaultService.getExpiring(req.userId!, daysAhead);
    res.json({ success: true, data: items });
  } catch (err) {
    console.error('[Vault-Controller] 过期提醒查询失败:', err);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to get expiring items' },
    });
  }
}

export async function batchDeleteItems(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { itemIds } = req.body;
    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'itemIds 必须是非空数组' },
      });
      return;
    }

    const result = await vaultService.batchDelete(req.userId!, itemIds);

    await auditService.log(req.userId!, 'BATCH_DELETE', {
      resourceType: 'vault_item',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      details: { count: result.deleted },
    });

    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: '批量删除失败' },
    });
  }
}

export async function batchMoveToFolder(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { itemIds, folderId } = req.body;
    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'itemIds 必须是非空数组' },
      });
      return;
    }

    const result = await vaultService.batchMoveToFolder(req.userId!, itemIds, folderId ?? null);

    await auditService.log(req.userId!, 'BATCH_MOVE', {
      resourceType: 'vault_item',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      details: { count: result.moved, folderId: folderId ?? null },
    });

    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: '批量移动失败' },
    });
  }
}

export async function batchAddTags(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { itemIds, tags } = req.body;
    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'itemIds 必须是非空数组' },
      });
      return;
    }
    if (!Array.isArray(tags) || tags.length === 0) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'tags 必须是非空数组' },
      });
      return;
    }

    const result = await vaultService.batchAddTags(req.userId!, itemIds, tags);

    await auditService.log(req.userId!, 'BATCH_ADD_TAGS', {
      resourceType: 'vault_item',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      details: { count: result.updated, tags },
    });

    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: '批量添加标签失败' },
    });
  }
}

export async function batchRemoveTags(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { itemIds, tags } = req.body;
    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'itemIds 必须是非空数组' },
      });
      return;
    }
    if (!Array.isArray(tags) || tags.length === 0) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'tags 必须是非空数组' },
      });
      return;
    }

    const result = await vaultService.batchRemoveTags(req.userId!, itemIds, tags);

    await auditService.log(req.userId!, 'BATCH_REMOVE_TAGS', {
      resourceType: 'vault_item',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      details: { count: result.updated, tags },
    });

    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: '批量移除标签失败' },
    });
  }
}

export async function batchMoveToVault(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { itemIds, targetVaultId, masterPassword } = req.body;
    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'itemIds 必须是非空数组' },
      });
      return;
    }
    if (!masterPassword) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'masterPassword 是移动密码库所必需的' },
      });
      return;
    }

    const result = await vaultService.batchMoveToVault(req.userId!, itemIds, targetVaultId ?? null, masterPassword);

    await auditService.log(req.userId!, 'BATCH_MOVE_VAULT', {
      resourceType: 'vault_item',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      details: { count: result.moved, targetVaultId: targetVaultId ?? 'personal' },
    });

    res.json({ success: true, data: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'VAULT_PERMISSION_DENIED') {
      res.status(403).json({
        success: false,
        error: { code: 'VAULT_PERMISSION_DENIED', message: '无权操作该密码库' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: '批量移动到密码库失败' },
    });
  }
}

export async function batchRestoreItems(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { itemIds } = req.body;
    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'itemIds 必须是非空数组' },
      });
      return;
    }

    const result = await vaultService.batchRestore(req.userId!, itemIds);

    await auditService.log(req.userId!, 'BATCH_RESTORE', {
      resourceType: 'vault_item',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      details: { count: result.restored },
    });

    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: '批量恢复失败' },
    });
  }
}

export async function exportItems(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { masterPassword, vaultId, plaintext } = req.query;
    if (!masterPassword || typeof masterPassword !== 'string') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '主密码不能为空' },
      });
      return;
    }

    const isPlaintext = plaintext === 'true';
    console.log(`[Export] 用户 ${req.userId} 开始导出数据 | vaultId=${vaultId ?? '个人'} | plaintext=${isPlaintext}`);
    const data = await vaultService.exportAll(req.userId!, masterPassword, vaultId as string | undefined, isPlaintext);
    console.log(`[Export] 导出完成, 用户=${req.userId}`);

    await auditService.log(req.userId!, 'EXPORT', {
      resourceType: 'vault',
      resourceId: vaultId as string | undefined,
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    res.json({ success: true, data });
  } catch (err) {
    console.error('[Export] 导出失败:', err);
    const message = err instanceof Error ? err.message : '';
    if (message.includes('decrypt') || message.includes('HMAC')) {
      res.status(401).json({
        success: false,
        error: { code: 'DECRYPT_FAILED', message: '主密码不正确，无法解密数据' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: '导出失败' },
    });
  }
}

export async function importItems(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { masterPassword, data, vaultId } = req.body;

    if (!masterPassword || typeof masterPassword !== 'string') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '主密码不能为空' },
      });
      return;
    }

    if (!data || typeof data !== 'object') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '导入数据不能为空' },
      });
      return;
    }

    console.log(`[Import] 用户 ${req.userId} 开始导入数据 | vaultId=${vaultId ?? '个人'}`);
    const result = await vaultService.importAll(req.userId!, masterPassword, data, vaultId as string | undefined);
    console.log(`[Import] 导入完成: ${result.foldersImported} 文件夹, ${result.itemsImported} 新增, ${result.itemsUpdated} 更新, ${result.itemsSkipped} 跳过`);

    await auditService.log(req.userId!, 'IMPORT', {
      resourceType: 'vault',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    res.json({ success: true, data: result });
  } catch (err) {
    console.error('[Import] 导入失败:', err);
    const message = err instanceof Error ? err.message : '';
    if (message === 'ORG_EXPORT_CANNOT_IMPORT_TO_PERSONAL') {
      res.status(400).json({
        success: false,
        error: { code: 'ORG_EXPORT_CANNOT_IMPORT_TO_PERSONAL', message: '组织密码库导出的数据不能导入到个人密码库' },
      });
      return;
    }
    if (message === 'VAULT_NOT_FOUND' || message === 'VAULT_KEY_DECRYPT_FAILED') {
      res.status(400).json({
        success: false,
        error: { code: message, message: '密码库访问失败，请重试' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: '导入失败' },
    });
  }
}