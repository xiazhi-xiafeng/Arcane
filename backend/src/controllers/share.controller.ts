import type { Response } from 'express';
import { shareService } from '../services/share.service.js';
import type { AuthRequest } from '../middleware/auth.js';

/** 共享密码项 */
export async function shareItem(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { itemId, targetUserId, permission } = req.body;
    const ownerId = req.userId!;

    if (!itemId || !targetUserId || !permission) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '请提供密码项ID、目标用户ID和权限' },
      });
      return;
    }

    if (permission !== 'view' && permission !== 'edit') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '权限只能是 view 或 edit' },
      });
      return;
    }

    const result = await shareService.shareItem(ownerId, itemId, targetUserId, permission);
    res.json({ success: true, data: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'SHARE_ITEM_NOT_FOUND') {
      res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: '密码项不存在' } });
      return;
    }
    if (message === 'SHARE_NOT_OWNER') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '只能共享自己的密码项' } });
      return;
    }
    if (message === 'SHARE_USER_NOT_FOUND') {
      res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: '目标用户不存在' } });
      return;
    }
    if (message === 'SHARE_SELF') {
      res.status(400).json({ success: false, error: { code: 'BAD_REQUEST', message: '不能共享给自己' } });
      return;
    }
    console.error('Share error:', message);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '共享失败' } });
  }
}

/** 取消共享 */
export async function unshareItem(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { shareId } = req.params;
    const ownerId = req.userId!;
    const shareIdStr = shareId as string;

    await shareService.unshareItem(ownerId, shareIdStr);
    res.json({ success: true, data: { message: '已取消共享' } });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'SHARE_NOT_FOUND') {
      res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: '共享记录不存在' } });
      return;
    }
    if (message === 'SHARE_NOT_OWNER') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '只能取消自己的共享' } });
      return;
    }
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '取消共享失败' } });
  }
}

/** 获取密码项的共享列表 */
export async function getItemShares(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { itemId } = req.params;
    const ownerId = req.userId!;
    const itemIdStr = itemId as string;

    const shares = await shareService.getItemShares(ownerId, itemIdStr);
    res.json({ success: true, data: shares });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'SHARE_NOT_OWNER') {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: '只能查看自己密码项的共享' } });
      return;
    }
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '获取共享列表失败' } });
  }
}

/** 获取共享给当前用户的密码项 */
export async function getSharedWithMe(req: AuthRequest, res: Response): Promise<void> {
  try {
    const userId = req.userId!;
    const { masterPassword } = req.query;

    if (!masterPassword || typeof masterPassword !== 'string') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '需要提供主密码以解密共享项' },
      });
      return;
    }

    const items = await shareService.getSharedWithMe(userId, masterPassword);
    res.json({ success: true, data: items });
  } catch {
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '获取共享密码项失败' } });
  }
}
