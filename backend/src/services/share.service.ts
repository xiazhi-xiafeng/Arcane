import { getDb } from '../config/database.js';
import { sharedItems, vaultItems, users } from '../models/schema.js';
import { eq, and } from 'drizzle-orm';
import { generateId } from '../config/jwt.js';

export interface ShareInfo {
  id: string;
  itemId: string;
  ownerId: string;
  ownerUsername: string;
  sharedWithUserId: string;
  sharedWithUsername: string;
  permission: 'view' | 'edit';
  createdAt: string;
  title: string;
}

export class ShareService {
  /** 共享密码项给其他用户 */
  async shareItem(ownerId: string, itemId: string, targetUserId: string, permission: 'view' | 'edit'): Promise<ShareInfo> {
    const db = getDb();

    // 验证密码项属于当前用户
    const item = db.select({ id: vaultItems.id, title: vaultItems.title, userId: vaultItems.userId })
      .from(vaultItems)
      .where(eq(vaultItems.id, itemId))
      .limit(1)
      .get();

    if (!item) {
      throw new Error('SHARE_ITEM_NOT_FOUND');
    }
    if (item.userId !== ownerId) {
      throw new Error('SHARE_NOT_OWNER');
    }

    // 验证目标用户存在
    const targetUser = db.select({ id: users.id, username: users.username })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1)
      .get();

    if (!targetUser) {
      throw new Error('SHARE_USER_NOT_FOUND');
    }

    if (targetUserId === ownerId) {
      throw new Error('SHARE_SELF');
    }

    // 检查是否已经共享
    const existing = db.select({ id: sharedItems.id, createdAt: sharedItems.createdAt })
      .from(sharedItems)
      .where(and(eq(sharedItems.itemId, itemId), eq(sharedItems.sharedWithUserId, targetUserId)))
      .limit(1)
      .get();

    let shareId: string;
    let shareCreatedAt: string;

    if (existing) {
      // 更新权限，保留原有ID和创建时间
      db.update(sharedItems)
        .set({ permission })
        .where(eq(sharedItems.id, existing.id))
        .run();
      shareId = existing.id;
      shareCreatedAt = existing.createdAt;
    } else {
      shareId = generateId();
      shareCreatedAt = new Date().toISOString();
      db.insert(sharedItems).values({
        id: shareId,
        itemId,
        ownerId,
        sharedWithUserId: targetUserId,
        permission,
        createdAt: shareCreatedAt,
      }).run();
    }

    // 获取 owner 用户名
    const owner = db.select({ username: users.username })
      .from(users)
      .where(eq(users.id, ownerId))
      .limit(1)
      .get();

    return {
      id: shareId,
      itemId,
      ownerId,
      ownerUsername: owner?.username ?? '',
      sharedWithUserId: targetUserId,
      sharedWithUsername: targetUser.username,
      permission,
      createdAt: shareCreatedAt,
      title: item.title,
    };
  }

  /** 取消共享 */
  async unshareItem(ownerId: string, shareId: string): Promise<void> {
    const db = getDb();

    const share = db.select({ id: sharedItems.id, ownerId: sharedItems.ownerId })
      .from(sharedItems)
      .where(eq(sharedItems.id, shareId))
      .limit(1)
      .get();

    if (!share) {
      throw new Error('SHARE_NOT_FOUND');
    }
    if (share.ownerId !== ownerId) {
      throw new Error('SHARE_NOT_OWNER');
    }

    db.delete(sharedItems).where(eq(sharedItems.id, shareId)).run();
  }

  /** 获取密码项的共享列表 */
  async getItemShares(ownerId: string, itemId: string): Promise<ShareInfo[]> {
    const db = getDb();

    // 验证密码项属于当前用户
    const item = db.select({ id: vaultItems.id, userId: vaultItems.userId, title: vaultItems.title })
      .from(vaultItems)
      .where(eq(vaultItems.id, itemId))
      .limit(1)
      .get();

    if (!item || item.userId !== ownerId) {
      throw new Error('SHARE_NOT_OWNER');
    }

    const shares = db.select({
      id: sharedItems.id,
      itemId: sharedItems.itemId,
      ownerId: sharedItems.ownerId,
      sharedWithUserId: sharedItems.sharedWithUserId,
      permission: sharedItems.permission,
      createdAt: sharedItems.createdAt,
    })
      .from(sharedItems)
      .where(eq(sharedItems.itemId, itemId))
      .all();

    // 获取用户名
    const result: ShareInfo[] = [];
    for (const share of shares) {
      const owner = db.select({ username: users.username }).from(users).where(eq(users.id, share.ownerId)).limit(1).get();
      const target = db.select({ username: users.username }).from(users).where(eq(users.id, share.sharedWithUserId)).limit(1).get();
      result.push({
        ...share,
        ownerUsername: owner?.username ?? '',
        sharedWithUsername: target?.username ?? '',
        title: item.title,
      });
    }

    return result;
  }

  /** 获取共享给当前用户的密码项列表 */
  async getSharedWithMe(userId: string, _masterPassword: string): Promise<Array<{
    id: string;
    title: string;
    username: string | null;
    url: string | null;
    password: string;
    notes: string | null;
    tags: string[] | null;
    ownerId: string;
    ownerUsername: string;
    permission: 'view' | 'edit';
    shareId: string;
  }>> {
    const db = getDb();

    // 查询共享给当前用户的记录
    const shares = db.select({
      id: sharedItems.id,
      itemId: sharedItems.itemId,
      permission: sharedItems.permission,
      ownerId: sharedItems.ownerId,
    })
      .from(sharedItems)
      .where(eq(sharedItems.sharedWithUserId, userId))
      .all();

    const result = [];
    for (const share of shares) {
      // 获取密码项（加密数据）
      const item = db.select()
        .from(vaultItems)
        .where(eq(vaultItems.id, share.itemId))
        .limit(1)
        .get();

      if (!item) continue;

      // 获取所有者用户名
      const owner = db.select({ username: users.username }).from(users).where(eq(users.id, share.ownerId)).limit(1).get();

      result.push({
        id: item.id,
        title: item.title,
        username: item.username,
        url: item.url,
        password: item.password,
        notes: item.notes,
        tags: item.tags ? JSON.parse(item.tags) : null,
        ownerId: share.ownerId,
        ownerUsername: owner?.username ?? '',
        permission: share.permission as 'view' | 'edit',
        shareId: share.id,
      });
    }

    return result;
  }
}

export const shareService = new ShareService();
