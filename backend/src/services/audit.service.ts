import { getDb } from '../config/database.js';
import { auditLogs } from '../models/schema.js';
import { eq, desc, lt } from 'drizzle-orm';

/** 审计日志操作说明映射（中文） */
export const ACTION_LABELS: Record<string, string> = {
  REGISTER: '注册账号',
  LOGIN: '登录',
  LOGIN_FAILED: '登录失败',
  LOGOUT: '登出',
  '2FA_ENABLE': '启用两步验证',
  '2FA_DISABLE': '禁用两步验证',
  '2FA_LOGIN': '两步验证登录',
  CREATE_ITEM: '创建密码项',
  UPDATE_ITEM: '更新密码项',
  DELETE_ITEM: '删除密码项',
  BATCH_DELETE: '批量删除',
  BATCH_MOVE: '批量移动到文件夹',
  BATCH_ADD_TAGS: '批量添加标签',
  BATCH_REMOVE_TAGS: '批量移除标签',
  BATCH_MOVE_VAULT: '批量移动到密码库',
  BATCH_RESTORE: '批量恢复',
  EXPORT: '导出数据',
  IMPORT: '导入数据',
};

/** 默认日志保留天数（可通过 AUDIT_RETENTION_DAYS 环境变量覆盖） */
const DEFAULT_RETENTION_DAYS = parseInt(process.env.AUDIT_RETENTION_DAYS || '90', 10);

export interface AuditLogEntry {
  id: string;
  action: string;
  actionLabel: string;
  resourceType: string | null;
  resourceId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export class AuditService {
  /** 查询用户审计日志 */
  async list(
    userId: string,
    options: { page?: number; limit?: number } = {},
  ): Promise<{ entries: AuditLogEntry[]; total: number }> {
    const db = getDb();
    const page = options.page || 1;
    const limit = options.limit || 50;
    const offset = (page - 1) * limit;

    const allRows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, userId))
      .orderBy(desc(auditLogs.createdAt));

    const total = allRows.length;
    const paged = allRows.slice(offset, offset + limit);

    return {
      entries: paged.map((row) => ({
        id: row.id,
        action: row.action,
        actionLabel: ACTION_LABELS[row.action] ?? row.action,
        resourceType: row.resourceType ?? null,
        resourceId: row.resourceId ?? null,
        ipAddress: row.ipAddress ?? null,
        userAgent: row.userAgent ?? null,
        details: row.details ? JSON.parse(row.details) : null,
        createdAt: row.createdAt,
      })),
      total,
    };
  }

  /** 记录审计日志 */
  async log(
    userId: string,
    action: string,
    options: {
      resourceType?: string;
      resourceId?: string;
      ipAddress?: string;
      userAgent?: string;
      details?: Record<string, unknown>;
    } = {},
  ): Promise<void> {
    const db = getDb();
    const id = crypto.randomUUID();

    await db.insert(auditLogs).values({
      id,
      userId,
      action,
      resourceType: options.resourceType ?? null,
      resourceId: options.resourceId ?? null,
      ipAddress: options.ipAddress ?? null,
      userAgent: options.userAgent ?? null,
      details: options.details ? JSON.stringify(options.details) : null,
      createdAt: new Date().toISOString(),
    });
  }

  /** 清理过期审计日志 */
  async cleanup(retentionDays: number = DEFAULT_RETENTION_DAYS): Promise<number> {
    const db = getDb();
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();

    const result = await db
      .delete(auditLogs)
      .where(lt(auditLogs.createdAt, cutoff));

    const deleted = (result as unknown as { rowsAffected?: number }).rowsAffected ?? 0;
    if (deleted > 0) {
      console.info(`[Audit-Service] 清理过期日志: 删除 ${deleted} 条 (保留 ${retentionDays} 天)`);
    }
    return deleted;
  }
}

export const auditService = new AuditService();
