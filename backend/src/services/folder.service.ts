import { getDb } from '../config/database.js';
import { folders, vaultItems } from '../models/schema.js';
import { eq, and, asc, isNull } from 'drizzle-orm';
import { generateId } from '../config/jwt.js';

export interface FolderInput {
  name: string;
  icon?: string;
  color?: string;
  vaultId?: string | null;
}

export interface FolderOutput {
  id: string;
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
  itemCount: number;
  vaultId: string | null;
  createdAt: string;
  updatedAt: string;
}

export class FolderService {
  async list(userId: string, vaultId?: string | null): Promise<FolderOutput[]> {
    console.info('[Folder-Service] list() | userId=%s | vaultId=%s', userId, vaultId ?? '-');
    const db = getDb();

    // 构建查询条件
    let whereCondition;
    if (vaultId === null) {
      // 查询个人文件夹（vaultId IS NULL）
      whereCondition = and(eq(folders.userId, userId), isNull(folders.vaultId));
    } else if (vaultId) {
      // 查询指定密码库的文件夹：不限制 userId，因为组织文件夹由创建者创建但所有成员可见
      whereCondition = eq(folders.vaultId, vaultId);
    } else {
      // 查询所有文件夹
      whereCondition = eq(folders.userId, userId);
    }

    const rows = await db
      .select()
      .from(folders)
      .where(whereCondition)
      .orderBy(asc(folders.sortOrder));

    console.info('[Folder-Service] list() 查询结果 | count=%d | vaultId=%s | names=%s',
      rows.length, vaultId ?? '全部', rows.map((r) => r.name).join(','));

    // 批量统计文件夹的密码项数量
    // 个人视图：统计 userId 匹配且 vaultId 为 null 的项
    // 组织视图：统计 vaultId 匹配的项（不限制 userId，因为组织密码项可能由其他成员创建）
    let itemCountCondition;
    if (vaultId) {
      itemCountCondition = and(eq(vaultItems.vaultId, vaultId), isNull(vaultItems.deletedAt));
    } else if (vaultId === null) {
      itemCountCondition = and(eq(vaultItems.userId, userId), isNull(vaultItems.vaultId), isNull(vaultItems.deletedAt));
    } else {
      itemCountCondition = and(eq(vaultItems.userId, userId), isNull(vaultItems.deletedAt));
    }

    const allItems = db
      .select({
        folderId: vaultItems.folderId,
      })
      .from(vaultItems)
      .where(itemCountCondition)
      .all();

    const countMap = new Map<string, number>();
    for (const item of allItems) {
      if (item.folderId) {
        countMap.set(item.folderId, (countMap.get(item.folderId) ?? 0) + 1);
      }
    }

    const result = rows.map((row) => ({
      id: row.id,
      name: row.name,
      icon: row.icon ?? 'folder',
      color: row.color ?? '#1a237e',
      sortOrder: row.sortOrder ?? 0,
      itemCount: countMap.get(row.id) ?? 0,
      vaultId: row.vaultId ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
    console.info('[Folder-Service] list() 完成 | count=%d | vaultId=%s', result.length, vaultId ?? '-');
    return result;
  }

  async create(userId: string, input: FolderInput): Promise<FolderOutput> {
    console.info('[Folder-Service] create() | userId=%s | name=%s | vaultId=%s', userId, input.name, input.vaultId ?? '-');
    const db = getDb();
    const id = generateId();
    const now = new Date().toISOString();

    // 获取当前最大排序值
    const existing = await db
      .select()
      .from(folders)
      .where(eq(folders.userId, userId))
      .orderBy(asc(folders.sortOrder))
      .all();

    const maxOrder = existing.length > 0
      ? Math.max(...existing.map((f) => f.sortOrder ?? 0))
      : -1;

    await db.insert(folders).values({
      id,
      userId,
      vaultId: input.vaultId ?? null,
      name: input.name,
      icon: input.icon ?? 'folder',
      color: input.color ?? '#1a237e',
      sortOrder: maxOrder + 1,
      createdAt: now,
      updatedAt: now,
    });
    console.info('[Folder-Service] create() 完成 | id=%s | name=%s | vaultId=%s', id, input.name, input.vaultId ?? '-');

    return {
      id,
      name: input.name,
      icon: input.icon ?? 'folder',
      color: input.color ?? '#1a237e',
      sortOrder: maxOrder + 1,
      itemCount: 0,
      vaultId: input.vaultId ?? null,
      createdAt: now,
      updatedAt: now,
    };
  }

  async update(
    id: string,
    userId: string,
    input: Partial<FolderInput>,
  ): Promise<FolderOutput> {
    console.info('[Folder-Service] update() | folderId=%s | userId=%s | fields=%s', id, userId, Object.keys(input).join(','));
    const db = getDb();
    const now = new Date().toISOString();

    const updates: Record<string, unknown> = { updatedAt: now };
    if (input.name !== undefined) updates.name = input.name;
    if (input.icon !== undefined) updates.icon = input.icon;
    if (input.color !== undefined) updates.color = input.color;

    await db
      .update(folders)
      .set(updates)
      .where(and(eq(folders.id, id), eq(folders.userId, userId)));

    const row = await db
      .select()
      .from(folders)
      .where(and(eq(folders.id, id), eq(folders.userId, userId)))
      .get();

    if (!row) {
      throw new Error('FOLDER_NOT_FOUND');
    }

    const count = db
      .select({ folderId: vaultItems.folderId })
      .from(vaultItems)
      .where(and(eq(vaultItems.userId, userId), eq(vaultItems.folderId, id), isNull(vaultItems.deletedAt)))
      .all()
      .length;

    return {
      id: row.id,
      name: row.name,
      icon: row.icon ?? 'folder',
      color: row.color ?? '#1a237e',
      sortOrder: row.sortOrder ?? 0,
      itemCount: count,
      vaultId: row.vaultId ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async delete(id: string, userId: string): Promise<void> {
    console.info('[Folder-Service] delete() | folderId=%s | userId=%s', id, userId);
    const db = getDb();

    // 将该文件夹下的密码项设为未分类
    await db
      .update(vaultItems)
      .set({ folderId: null })
      .where(
        and(eq(vaultItems.userId, userId), eq(vaultItems.folderId, id)),
      );

    await db
      .delete(folders)
      .where(and(eq(folders.id, id), eq(folders.userId, userId)));
    console.info('[Folder-Service] delete() 完成 | folderId=%s', id);
  }

  async reorder(
    userId: string,
    orderedIds: string[],
  ): Promise<void> {
    console.info('[Folder-Service] reorder() | userId=%s | count=%d', userId, orderedIds.length);
    const db = getDb();
    for (let i = 0; i < orderedIds.length; i++) {
      await db
        .update(folders)
        .set({ sortOrder: i })
        .where(
          and(eq(folders.id, orderedIds[i]), eq(folders.userId, userId)),
        );
    }
  }
}

export const folderService = new FolderService();