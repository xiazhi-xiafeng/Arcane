import type { Response } from 'express';
import { auditService } from '../services/audit.service.js';
import type { AuthRequest } from '../middleware/auth.js';

export async function listAuditLogs(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { page, limit } = req.query;
    const result = await auditService.list(req.userId!, {
      page: page ? parseInt(page as string) : 1,
      limit: limit ? parseInt(limit as string) : 50,
    });

    console.log('[Audit-Controller] 查询审计日志: userId=%s, 结果数=%d', req.userId, result.entries.length);
    res.json({ success: true, data: result });
  } catch (err) {
    console.error('[Audit-Controller] 查询审计日志失败:', err);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to get audit logs' },
    });
  }
}
