import { getDb } from '../config/database.js';
import { auditLogs } from '../models/schema.js';
import { eq, desc } from 'drizzle-orm';

export interface AuditLogEntry {
  id: string;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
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

    console.log('[Audit-Service] 查询审计日志: userId=%s, page=%d, total=%d', userId, page, total);

    return {
      entries: paged.map((row) => ({
        id: row.id,
        action: row.action,
        resourceType: row.resourceType ?? null,
        resourceId: row.resourceId ?? null,
        ipAddress: row.ipAddress ?? null,
        userAgent: row.userAgent ?? null,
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
      createdAt: new Date().toISOString(),
    });

    console.log('[Audit-Service] 记录审计日志: userId=%s, action=%s, resource=%s',
      userId, action, options.resourceId ?? '-');
  }
}

export const auditService = new AuditService();
