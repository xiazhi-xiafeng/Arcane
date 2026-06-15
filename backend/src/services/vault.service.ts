import { getDb } from '../config/database.js';
import { vaultItems, folders, vaults, vaultPermissions, orgMembers } from '../models/schema.js';
import { eq, and, isNull, sql, desc, or } from 'drizzle-orm';
import { generateId } from '../config/jwt.js';
import { encryptPipeline, decryptPipeline, decryptVaultKey, generateVaultKey, encryptVaultKey } from '../crypto/index.js';
import type { EncryptedPacket } from '../crypto/index.js';

export interface CreateVaultItemInput {
  title: string;
  username?: string;
  password: string;
  url?: string;
  notes?: string;
  tags?: string[];
  folderId?: string | null;
  vaultId?: string | null;
  expiresAt?: string | null;
}

export interface VaultItemOutput {
  id: string;
  title: string;
  username?: string;
  password: string;
  url?: string;
  notes?: string;
  tags: string[];
  folderId: string | null;
  vaultId: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string | null;
}

export class VaultService {
  /**
   * 检查用户对密码库的访问权限
   * @returns 权限级别: 'manage' | 'edit' | 'view' | null(无权限)
   */
  private checkVaultAccess(userId: string, vaultId: string): string | null {
    const db = getDb();

    // 1. 检查直接权限
    const perm = db.select({ permission: vaultPermissions.permission }).from(vaultPermissions)
      .where(and(eq(vaultPermissions.vaultId, vaultId), eq(vaultPermissions.userId, userId))).limit(1).get();
    if (perm) {
      console.info('[Vault-Service] checkVaultAccess: 直接权限=%s, vaultId=%s', perm.permission, vaultId);
      return perm.permission;
    }

    // 2. 检查组织角色（owner/admin 自动获得 manage 权限）
    const vault = db.select({ orgId: vaults.orgId }).from(vaults).where(eq(vaults.id, vaultId)).limit(1).get();
    if (vault?.orgId) {
      const orgMember = db.select({ role: orgMembers.role }).from(orgMembers)
        .where(and(eq(orgMembers.orgId, vault.orgId), eq(orgMembers.userId, userId))).limit(1).get();
      if (orgMember?.role === 'owner' || orgMember?.role === 'admin') {
        console.info('[Vault-Service] checkVaultAccess: 通过组织角色获得manage权限, role=%s', orgMember.role);
        return 'manage';
      }
    }

    console.info('[Vault-Service] checkVaultAccess: 无权限, vaultId=%s, userId=%s', vaultId, userId);
    return null;
  }

  /**
   * 获取密码库的 vault key（使用服务器密钥解密）
   * 如果 vault 没有 vaultKeyEncrypted，自动生成并保存
   */
  private async getVaultKey(vaultId: string): Promise<string> {
    const db = getDb();

    const vault = db.select({ vaultKeyEncrypted: vaults.vaultKeyEncrypted })
      .from(vaults).where(eq(vaults.id, vaultId)).limit(1).get();

    if (!vault) {
      throw new Error('VAULT_NOT_FOUND');
    }

    if (vault.vaultKeyEncrypted) {
      try {
        const vaultKey = decryptVaultKey(vault.vaultKeyEncrypted);
        console.info('[Vault-Service] getVaultKey: 解密成功 | vaultId=%s | keyLen=%d', vaultId, vaultKey.length);
        return vaultKey;
      } catch (err) {
        console.error('[Vault-Service] getVaultKey: 解密失败 | vaultId=%s | error=%s', vaultId, err instanceof Error ? err.message : String(err));
        throw new Error('VAULT_KEY_DECRYPT_FAILED');
      }
    }

    // 没有 vault key（旧 vault），自动生成并保存
    console.info('[Vault-Service] getVaultKey: vault 无加密 key，自动生成 | vaultId=%s', vaultId);
    const newVaultKey = generateVaultKey();
    const vaultKeyEncrypted = encryptVaultKey(newVaultKey);
    await db.update(vaults)
      .set({ vaultKeyEncrypted })
      .where(eq(vaults.id, vaultId));
    console.info('[Vault-Service] getVaultKey: 已为 vault 生成并保存 vault key | vaultId=%s', vaultId);
    return newVaultKey;
  }

  /**
   * 验证用户对密码库有最低权限
   * @throws VAULT_PERMISSION_DENIED
   */
  private requireVaultAccess(userId: string, vaultId: string, minPermission: 'manage' | 'edit' | 'view' = 'view'): string {
    const perm = this.checkVaultAccess(userId, vaultId);
    if (!perm) throw new Error('VAULT_PERMISSION_DENIED');

    const levels: Record<string, number> = { view: 1, edit: 2, manage: 3 };
    if ((levels[perm] ?? 0) < (levels[minPermission] ?? 0)) {
      console.info('[Vault-Service] requireVaultAccess: 权限不足, 需要=%s, 实际=%s', minPermission, perm);
      throw new Error('VAULT_PERMISSION_DENIED');
    }
    return perm;
  }

  async create(
    userId: string,
    masterPassword: string,
    input: CreateVaultItemInput,
  ): Promise<{ id: string }> {
    console.info('[Vault-Service] create() 开始 | userId=%s | title=%s | vaultId=%s | hasFolder=%s | hasExpires=%s',
      userId, input.title?.substring(0, 20), input.vaultId ?? 'personal', !!input.folderId, !!input.expiresAt);

    // 如果指定了 vaultId，验证用户有编辑权限
    if (input.vaultId) {
      this.requireVaultAccess(userId, input.vaultId, 'edit');
      console.info('[Vault-Service] create() 密码库权限验证通过 | vaultId=%s', input.vaultId);
    }

    const db = getDb();
    const id = generateId();
    const now = new Date().toISOString();

    // 确定加密密钥：组织密码库用 vault key，个人密码用 masterPassword
    let encryptionKey = masterPassword;
    if (input.vaultId) {
      const vaultKey = await this.getVaultKey(input.vaultId);
      if (vaultKey) {
        encryptionKey = vaultKey;
        console.info('[Vault-Service] create() 使用 vault key 加密 | vaultId=%s', input.vaultId);
      } else {
        console.info('[Vault-Service] create() 无 vault key，使用 masterPassword | vaultId=%s', input.vaultId);
      }
    }

    console.info('[Vault-Service] create() 加密密码字段 | itemId=%s', id);
    const encryptedPassword = await encryptPipeline(input.password, encryptionKey);
    const encryptedTitle = await encryptPipeline(input.title, encryptionKey);
    const encryptedUsername = input.username
      ? await encryptPipeline(input.username, encryptionKey)
      : null;
    const encryptedUrl = input.url
      ? await encryptPipeline(input.url, encryptionKey)
      : null;
    const encryptedNotes = input.notes
      ? await encryptPipeline(input.notes, encryptionKey)
      : null;

    console.info('[Vault-Service] create() 写入数据库 | itemId=%s', id);
    await db.insert(vaultItems).values({
      id,
      userId,
      vaultId: input.vaultId ?? null,
      folderId: input.folderId ?? null,
      title: this.packEncrypted(encryptedTitle),
      username: encryptedUsername ? this.packEncrypted(encryptedUsername) : null,
      password: this.packEncrypted(encryptedPassword),
      url: encryptedUrl ? this.packEncrypted(encryptedUrl) : null,
      notes: encryptedNotes ? this.packEncrypted(encryptedNotes) : null,
      tags: JSON.stringify(input.tags || []),
      encryptionVersion: 1,
      salt: encryptedPassword.salt,
      aesIv: encryptedPassword.aesIv,
      aesAuthTag: encryptedPassword.aesAuthTag,
      serpentIv: encryptedPassword.serpentIv,
      hmacSignature: encryptedPassword.hmacSignature,
      expiresAt: input.expiresAt ?? null,
      createdAt: now,
      updatedAt: now,
    });

    console.info('[Vault-Service] create() 完成 | itemId=%s', id);
    return { id };
  }

  async list(
    userId: string,
    options: { page?: number; limit?: number; search?: string; tag?: string; folderId?: string; vaultId?: string; masterPassword?: string },
  ): Promise<{ items: VaultItemOutput[]; total: number }> {
    console.info('[Vault-Service] list() | userId=%s | page=%d | limit=%d | search=%s | tag=%s | folderId=%s | vaultId=%s | decrypt=%s',
      userId, options.page, options.limit, options.search ?? '-', options.tag ?? '-', options.folderId ?? '-', options.vaultId ?? '-', !!options.masterPassword);
    const db = getDb();
    const page = options.page || 1;
    const limit = options.limit || 20;
    const offset = (page - 1) * limit;

    const conditions = [isNull(vaultItems.deletedAt)];

    // vaultId 筛选逻辑
    if (options.vaultId) {
      // 指定密码库：验证权限后只查该密码库
      this.requireVaultAccess(userId, options.vaultId, 'view');
      conditions.push(eq(vaultItems.vaultId, options.vaultId));
      console.info('[Vault-Service] list() 按密码库查询 | vaultId=%s', options.vaultId);
    } else {
      // 未指定密码库：只查个人项（vaultId 为 null 且属于用户）
      conditions.push(eq(vaultItems.userId, userId));
      conditions.push(isNull(vaultItems.vaultId));
      console.info('[Vault-Service] list() 查个人项 | userId=%s', userId);
    }

    // 文件夹筛选
    if (options.folderId) {
      if (options.folderId === '__uncategorized__') {
        conditions.push(isNull(vaultItems.folderId));
      } else {
        conditions.push(eq(vaultItems.folderId, options.folderId));
      }
    }

    // 数据库级分页（避免全表加载到内存）
    const whereClause = and(...conditions);

    const countResult = await db
      .select({ count: sql<number>`count(*)` })
      .from(vaultItems)
      .where(whereClause);
    const total = countResult[0]?.count ?? 0;

    const paged = await db
      .select()
      .from(vaultItems)
      .where(whereClause)
      .orderBy(desc(vaultItems.createdAt))
      .limit(limit)
      .offset(offset);

    // 如果提供了 masterPassword，解密所有字段
    if (options.masterPassword) {
      // 预先获取 vault key（如果指定了 vaultId）
      let vaultKey: string | null = null;
      if (options.vaultId) {
        try {
          vaultKey = await this.getVaultKey(options.vaultId);
          console.info('[Vault-Service] list() 获取 vault key 成功 | vaultId=%s', options.vaultId);
        } catch (err) {
          console.warn('[Vault-Service] list() 获取 vault key 失败 | vaultId=%s | error=%s', options.vaultId, err instanceof Error ? err.message : String(err));
        }
      }

      const decryptedItems: VaultItemOutput[] = [];
      for (const row of paged) {
        try {
          // 确定解密密钥：
          // 1. 有 vaultId 的项优先用 vault key
          // 2. 如果 vault key 解密失败，回退到 masterPassword（兼容旧项）
          let decryptionKey = options.masterPassword;
          let usedVaultKey = false;
          if (row.vaultId && vaultKey) {
            decryptionKey = vaultKey;
            usedVaultKey = true;
          }

          const tryDecrypt = async (key: string): Promise<{
            title: string; password: string; username?: string; url?: string; notes?: string;
          }> => {
            const titlePacket = this.unpackEncrypted(row.title);
            const title = await decryptPipeline(titlePacket, key, titlePacket.shamirShards.slice(0, 3));

            const passPacket = this.unpackEncrypted(row.password);
            const password = await decryptPipeline(passPacket, key, passPacket.shamirShards.slice(0, 3));

            let username: string | undefined;
            if (row.username) {
              const packet = this.unpackEncrypted(row.username);
              username = await decryptPipeline(packet, key, packet.shamirShards.slice(0, 3));
            }

            let url: string | undefined;
            if (row.url) {
              const packet = this.unpackEncrypted(row.url);
              url = await decryptPipeline(packet, key, packet.shamirShards.slice(0, 3));
            }

            let notes: string | undefined;
            if (row.notes) {
              const packet = this.unpackEncrypted(row.notes);
              notes = await decryptPipeline(packet, key, packet.shamirShards.slice(0, 3));
            }

            return { title, password, username, url, notes };
          };

          let decrypted: Awaited<ReturnType<typeof tryDecrypt>>;
          try {
            decrypted = await tryDecrypt(decryptionKey);
          } catch (decryptErr) {
            // vault key 解密失败，回退到 masterPassword（兼容用 masterPassword 加密的旧项）
            if (usedVaultKey && options.masterPassword) {
              console.info('[Vault-Service] list() vault key 解密失败，回退 masterPassword | itemId=%s', row.id);
              try {
                decrypted = await tryDecrypt(options.masterPassword);
                // 旧项用 masterPassword 解密成功，标记需要重新加密
                console.info('[Vault-Service] list() masterPassword 解密成功，将用 vault key 重新加密 | itemId=%s', row.id);
                // 后台异步重新加密此旧项
                this.reEncryptItemWithVaultKey(row.id, vaultKey!, decrypted).catch((reEncErr) => {
                  console.warn('[Vault-Service] list() 重新加密旧项失败 | itemId=%s | error=%s', row.id, reEncErr instanceof Error ? reEncErr.message : String(reEncErr));
                });
              } catch (fallbackErr) {
                throw decryptErr; // 两种方式都失败，抛出原始错误
              }
            } else {
              throw decryptErr;
            }
          }

          decryptedItems.push({
            id: row.id,
            title: decrypted.title,
            username: decrypted.username,
            password: decrypted.password,
            url: decrypted.url,
            notes: decrypted.notes,
            tags: this.parseTagsSafely(row.tags, row.id),
            folderId: row.folderId ?? null,
            vaultId: row.vaultId ?? null,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            expiresAt: row.expiresAt ?? null,
          });
        } catch (err) {
          console.warn('[Vault-Service] list() 解密项失败 | itemId=%s | error=%s', row.id, err instanceof Error ? err.message : String(err));
          // 解密失败的项仍然返回，但标记为加密状态
          decryptedItems.push({
            id: row.id,
            title: '(解密失败)',
            username: undefined,
            password: '(解密失败)',
            url: undefined,
            notes: undefined,
            tags: this.parseTagsSafely(row.tags, row.id),
            folderId: row.folderId ?? null,
            vaultId: row.vaultId ?? null,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            expiresAt: row.expiresAt ?? null,
          });
        }
      }
      return { items: decryptedItems, total };
    }

    // 未提供 masterPassword，返回密文
    return {
      items: paged.map((row) => ({
        id: row.id,
        title: row.title,
        username: row.username || undefined,
        password: row.password,
        url: row.url || undefined,
        notes: row.notes || undefined,
        tags: this.parseTagsSafely(row.tags, row.id),
        folderId: row.folderId ?? null,
        vaultId: row.vaultId ?? null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        expiresAt: row.expiresAt ?? null,
      })),
      total,
    };
  }

  async getTags(userId: string): Promise<string[]> {
    const db = getDb();

    // 个人项的标签
    const personalRows = await db
      .select({ tags: vaultItems.tags })
      .from(vaultItems)
      .where(and(eq(vaultItems.userId, userId), isNull(vaultItems.deletedAt)));

    // 有权限的密码库项的标签
    const accessibleVaultIds = db.select({ vaultId: vaultPermissions.vaultId })
      .from(vaultPermissions)
      .where(eq(vaultPermissions.userId, userId)).all().map(r => r.vaultId);

    const orgVaultIds = db.select({ id: vaults.id })
      .from(vaults)
      .innerJoin(orgMembers, and(eq(orgMembers.orgId, vaults.orgId), eq(orgMembers.userId, userId)))
      .where(or(eq(orgMembers.role, 'owner'), eq(orgMembers.role, 'admin')))
      .all().map(r => r.id);

    const allAccessibleVaultIds = [...new Set([...accessibleVaultIds, ...orgVaultIds])];

    let vaultRows: { tags: string | null }[] = [];
    if (allAccessibleVaultIds.length > 0) {
      vaultRows = db.select({ tags: vaultItems.tags })
        .from(vaultItems)
        .where(and(
          isNull(vaultItems.deletedAt),
          or(...allAccessibleVaultIds.map(vid => eq(vaultItems.vaultId, vid)))
        )).all();
    }

    const tagSet = new Set<string>();
    for (const row of [...personalRows, ...vaultRows]) {
      for (const tag of this.parseTagsSafely(row.tags, '')) {
        tagSet.add(tag);
      }
    }

    return Array.from(tagSet).sort();
  }

  /** 安全解析 tags JSON，失败时返回空数组并记录日志 */
  private parseTagsSafely(rawTags: string | null | undefined, vaultItemId: string): string[] {
    if (!rawTags) return [];
    try {
      return JSON.parse(rawTags) as string[];
    } catch {
      console.warn(`[Vault-Service] Corrupted tags JSON for vault item ${vaultItemId}, raw: ${rawTags.substring(0, 200)}`);
      return [];
    }
  }

  async getDecrypted(
    id: string,
    userId: string,
    masterPassword: string,
  ): Promise<VaultItemOutput> {
    console.info('[Vault-Service] getDecrypted() | itemId=%s | userId=%s', id, userId);
    const db = getDb();
    const rows = await db
      .select()
      .from(vaultItems)
      .where(
        and(
          eq(vaultItems.id, id),
          isNull(vaultItems.deletedAt),
        ),
      )
      .limit(1);

    if (rows.length === 0) {
      console.warn('[Vault-Service] getDecrypted() 未找到项 | itemId=%s', id);
      throw new Error('VAULT_NOT_FOUND');
    }

    const row = rows[0];

    // 权限检查：个人项只允许所有者访问，密码库项需要密码库权限
    if (row.vaultId) {
      this.requireVaultAccess(userId, row.vaultId, 'view');
      console.info('[Vault-Service] getDecrypted() 密码库权限验证通过 | vaultId=%s', row.vaultId);
    } else if (row.userId !== userId) {
      console.info('[Vault-Service] getDecrypted() 非所有者访问个人项 | itemId=%s', id);
      throw new Error('VAULT_NOT_FOUND');
    }

    console.info('[Vault-Service] getDecrypted() 开始解密 | itemId=%s', id);

    // 确定解密密钥：有 vaultId 的项用 vault key，否则用 masterPassword
    let decryptionKey = masterPassword;
    if (row.vaultId) {
      try {
        const vaultKey = await this.getVaultKey(row.vaultId);
        if (vaultKey) {
          decryptionKey = vaultKey;
          console.info('[Vault-Service] getDecrypted() 使用 vault key | vaultId=%s', row.vaultId);
        }
      } catch (err) {
        console.warn('[Vault-Service] getDecrypted() 获取 vault key 失败，回退到 masterPassword | error=%s', err instanceof Error ? err.message : String(err));
      }
    }

    const passwordPacket = this.unpackEncrypted(row.password);

    try {
      const decryptedPassword = await decryptPipeline(
        passwordPacket,
        decryptionKey,
        passwordPacket.shamirShards.slice(0, 3),
      );

      const titlePacket = this.unpackEncrypted(row.title);
      const decryptedTitle = await decryptPipeline(
        titlePacket,
        decryptionKey,
        titlePacket.shamirShards.slice(0, 3),
      );

      let username: string | undefined;
      if (row.username) {
        const packet = this.unpackEncrypted(row.username);
        username = await decryptPipeline(packet, decryptionKey, packet.shamirShards.slice(0, 3));
      }

      let url: string | undefined;
      if (row.url) {
        const packet = this.unpackEncrypted(row.url);
        url = await decryptPipeline(packet, decryptionKey, packet.shamirShards.slice(0, 3));
      }

      let notes: string | undefined;
      if (row.notes) {
        const packet = this.unpackEncrypted(row.notes);
        notes = await decryptPipeline(packet, decryptionKey, packet.shamirShards.slice(0, 3));
      }

      return {
        id: row.id,
        title: decryptedTitle,
        username,
        password: decryptedPassword,
        url,
        notes,
        tags: this.parseTagsSafely(row.tags, row.id),
        folderId: row.folderId ?? null,
        vaultId: row.vaultId ?? null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        expiresAt: row.expiresAt ?? null,
      };
    } catch (err) {
      console.error('[Vault-Service] getDecrypted() 解密失败 | itemId=%s | error=%s', id, err instanceof Error ? err.message : String(err));
      throw new Error('VAULT_DECRYPT_FAILED');
    }
  }

  async update(
    id: string,
    userId: string,
    masterPassword: string,
    input: Partial<CreateVaultItemInput>,
  ): Promise<void> {
    console.info('[Vault-Service] update() | itemId=%s | userId=%s | fields=%s',
      id, userId, Object.keys(input).join(','));
    const db = getDb();

    // 先获取密码项，检查权限
    const existing = db.select({ userId: vaultItems.userId, vaultId: vaultItems.vaultId })
      .from(vaultItems).where(and(eq(vaultItems.id, id), isNull(vaultItems.deletedAt))).limit(1).get();
    if (!existing) throw new Error('VAULT_NOT_FOUND');

    // 权限检查
    if (existing.vaultId) {
      this.requireVaultAccess(userId, existing.vaultId, 'edit');
      console.info('[Vault-Service] update() 密码库权限验证通过 | vaultId=%s', existing.vaultId);
    } else if (existing.userId !== userId) {
      throw new Error('VAULT_NOT_FOUND');
    }

    // 如果要移动到新密码库，验证目标密码库权限
    if (input.vaultId !== undefined && input.vaultId) {
      this.requireVaultAccess(userId, input.vaultId, 'edit');
      console.info('[Vault-Service] update() 目标密码库权限验证通过 | vaultId=%s', input.vaultId);
    }

    const now = new Date().toISOString();

    const updates: Record<string, unknown> = { updatedAt: now };

    // 确定加密密钥：组织密码库用 vault key，个人密码用 masterPassword
    const targetVaultId = input.vaultId !== undefined ? input.vaultId : existing.vaultId;
    let encryptionKey = masterPassword;
    if (targetVaultId) {
      try {
        const vaultKey = await this.getVaultKey(targetVaultId);
        if (vaultKey) {
          encryptionKey = vaultKey;
          console.info('[Vault-Service] update() 使用 vault key 加密 | vaultId=%s', targetVaultId);
        }
      } catch (err) {
        console.warn('[Vault-Service] update() 获取 vault key 失败，回退到 masterPassword | error=%s', err instanceof Error ? err.message : String(err));
      }
    }

    if (input.password) {
      const encrypted = await encryptPipeline(input.password, encryptionKey);
      updates.password = this.packEncrypted(encrypted);
      updates.salt = encrypted.salt;
      updates.aesIv = encrypted.aesIv;
      updates.aesAuthTag = encrypted.aesAuthTag;
      updates.serpentIv = encrypted.serpentIv;
      updates.hmacSignature = encrypted.hmacSignature;
    }
    if (input.title) {
      const encrypted = await encryptPipeline(input.title, encryptionKey);
      updates.title = this.packEncrypted(encrypted);
    }
    if (input.username !== undefined) {
      updates.username = input.username
        ? this.packEncrypted(await encryptPipeline(input.username, encryptionKey))
        : null;
    }
    if (input.url !== undefined) {
      updates.url = input.url
        ? this.packEncrypted(await encryptPipeline(input.url, encryptionKey))
        : null;
    }
    if (input.notes !== undefined) {
      updates.notes = input.notes
        ? this.packEncrypted(await encryptPipeline(input.notes, encryptionKey))
        : null;
    }
    if (input.folderId !== undefined) {
      updates.folderId = input.folderId;
    }
    if (input.tags !== undefined) {
      updates.tags = JSON.stringify(input.tags);
    }
    if (input.expiresAt !== undefined) {
      updates.expiresAt = input.expiresAt;
    }
    if (input.vaultId !== undefined) {
      updates.vaultId = input.vaultId;
    }

    await db
      .update(vaultItems)
      .set(updates)
      .where(
        and(eq(vaultItems.id, id), isNull(vaultItems.deletedAt)),
      );
    console.info('[Vault-Service] update() 完成 | itemId=%s', id);
  }

  async delete(id: string, userId: string): Promise<void> {
    console.info('[Vault-Service] delete() | itemId=%s | userId=%s', id, userId);
    const db = getDb();

    // 先获取密码项，检查权限
    const existing = db.select({ userId: vaultItems.userId, vaultId: vaultItems.vaultId })
      .from(vaultItems).where(and(eq(vaultItems.id, id), isNull(vaultItems.deletedAt))).limit(1).get();
    if (!existing) throw new Error('VAULT_NOT_FOUND');

    // 权限检查
    if (existing.vaultId) {
      // 组织密码项：需要 manage 权限才能删除
      this.requireVaultAccess(userId, existing.vaultId, 'manage');
      console.info('[Vault-Service] delete() 密码库权限验证通过 | vaultId=%s | itemOwner=%s | operator=%s', existing.vaultId, existing.userId, userId);
    } else if (existing.userId !== userId) {
      // 个人密码项：只有创建者才能删除
      console.warn('[Vault-Service] delete() 越权尝试 | itemOwner=%s | operator=%s', existing.userId, userId);
      throw new Error('VAULT_NOT_FOUND');
    }

    // 执行软删除：个人项加 userId 约束，组织项加 vaultId 约束
    // 两者都包含 id 约束作为主键匹配
    const deleteCondition = existing.vaultId
      ? and(eq(vaultItems.id, id), eq(vaultItems.vaultId, existing.vaultId))
      : and(eq(vaultItems.id, id), eq(vaultItems.userId, userId));

    const result = await db
      .update(vaultItems)
      .set({ deletedAt: new Date().toISOString() })
      .where(deleteCondition);

    // 防御性检查：确认删除确实生效
    const affected = (result as unknown as { rowsAffected?: number }).rowsAffected;
    if (affected === 0) {
      console.error('[Vault-Service] delete() 安全警告：删除未生效 | itemId=%s | userId=%s', id, userId);
      throw new Error('VAULT_NOT_FOUND');
    }
    console.info('[Vault-Service] delete() 完成（软删除） | itemId=%s', id);
  }

  // ─── 浏览器扩展：按 URL 搜索 ───

  /** 根据域名搜索匹配的密码项（浏览器扩展自动填充用） */
  async searchByUrl(
    userId: string,
    masterPassword: string,
    url: string,
  ): Promise<Array<{ id: string; title: string; username: string | null; password: string; url: string | null }>> {
    const db = getDb();

    // 提取域名用于匹配
    let domain: string;
    try {
      domain = new URL(url).hostname;
    } catch {
      domain = url;
    }

    console.info('[Vault-Service] 扩展搜索: userId=%s, domain=%s', userId, domain);

    // 获取用户有权限访问的所有密码项（个人项 + 密码库项）
    const accessibleVaultIds = db.select({ vaultId: vaultPermissions.vaultId })
      .from(vaultPermissions)
      .where(eq(vaultPermissions.userId, userId)).all().map(r => r.vaultId);
    const orgVaultIds = db.select({ id: vaults.id })
      .from(vaults)
      .innerJoin(orgMembers, and(eq(orgMembers.orgId, vaults.orgId), eq(orgMembers.userId, userId)))
      .where(or(eq(orgMembers.role, 'owner'), eq(orgMembers.role, 'admin')))
      .all().map(r => r.id);
    const allAccessibleVaultIds = [...new Set([...accessibleVaultIds, ...orgVaultIds])];

    const conditions = [isNull(vaultItems.deletedAt)];
    if (allAccessibleVaultIds.length > 0) {
      conditions.push(
        or(
          and(eq(vaultItems.userId, userId), isNull(vaultItems.vaultId)),
          ...allAccessibleVaultIds.map(vid => eq(vaultItems.vaultId, vid))
        )!
      );
    } else {
      conditions.push(eq(vaultItems.userId, userId));
      conditions.push(isNull(vaultItems.vaultId));
    }

    const rows = await db
      .select()
      .from(vaultItems)
      .where(and(...conditions));

    const results: Array<{ id: string; title: string; username: string | null; password: string; url: string | null }> = [];

    for (const row of rows) {
      // URL 字段是加密的，需要解密后匹配
      try {
        let decryptedUrl: string | null = null;
        if (row.url) {
          const urlPacket = this.unpackEncrypted(row.url);
          decryptedUrl = await decryptPipeline(
            urlPacket,
            masterPassword,
            urlPacket.shamirShards.slice(0, 3),
          );
        }

        // 匹配域名
        if (decryptedUrl) {
          let itemDomain: string;
          try {
            itemDomain = new URL(decryptedUrl).hostname;
          } catch {
            itemDomain = decryptedUrl;
          }

          if (itemDomain === domain || itemDomain.endsWith(`.${domain}`) || domain.endsWith(`.${itemDomain}`)) {
            const titlePacket = this.unpackEncrypted(row.title);
            const decryptedTitle = await decryptPipeline(
              titlePacket,
              masterPassword,
              titlePacket.shamirShards.slice(0, 3),
            );

            const passPacket = this.unpackEncrypted(row.password);
            const decryptedPassword = await decryptPipeline(
              passPacket,
              masterPassword,
              passPacket.shamirShards.slice(0, 3),
            );

            let decryptedUsername: string | null = null;
            if (row.username) {
              const userPacket = this.unpackEncrypted(row.username);
              decryptedUsername = await decryptPipeline(
                userPacket,
                masterPassword,
                userPacket.shamirShards.slice(0, 3),
              );
            }

            results.push({
              id: row.id,
              title: decryptedTitle,
              username: decryptedUsername,
              password: decryptedPassword,
              url: decryptedUrl,
            });
          }
        }
      } catch {
        // 跳过解密失败的项
      }
    }

    console.log('[Vault-Service] 扩展搜索结果: %d 个匹配项', results.length);
    return results;
  }

  // ─── 过期提醒 ───

  /** 查询即将过期（默认30天内）和已过期的密码项 */
  async getExpiring(
    userId: string,
    daysAhead: number = 30,
  ): Promise<Array<{ id: string; title: string; expiresAt: string; daysLeft: number }>> {
    const db = getDb();
    const now = new Date();
    const threshold = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

    // 获取用户有权限访问的所有密码项
    const accessibleVaultIds = db.select({ vaultId: vaultPermissions.vaultId })
      .from(vaultPermissions)
      .where(eq(vaultPermissions.userId, userId)).all().map(r => r.vaultId);
    const orgVaultIds = db.select({ id: vaults.id })
      .from(vaults)
      .innerJoin(orgMembers, and(eq(orgMembers.orgId, vaults.orgId), eq(orgMembers.userId, userId)))
      .where(or(eq(orgMembers.role, 'owner'), eq(orgMembers.role, 'admin')))
      .all().map(r => r.id);
    const allAccessibleVaultIds = [...new Set([...accessibleVaultIds, ...orgVaultIds])];

    const conditions = [isNull(vaultItems.deletedAt)];
    if (allAccessibleVaultIds.length > 0) {
      conditions.push(
        or(
          and(eq(vaultItems.userId, userId), isNull(vaultItems.vaultId)),
          ...allAccessibleVaultIds.map(vid => eq(vaultItems.vaultId, vid))
        )!
      );
    } else {
      conditions.push(eq(vaultItems.userId, userId));
      conditions.push(isNull(vaultItems.vaultId));
    }

    const rows = await db
      .select({
        id: vaultItems.id,
        title: vaultItems.title,
        expiresAt: vaultItems.expiresAt,
      })
      .from(vaultItems)
      .where(and(...conditions));

    const result: Array<{ id: string; title: string; expiresAt: string; daysLeft: number }> = [];

    for (const row of rows) {
      if (!row.expiresAt) continue;
      const expiresDate = new Date(row.expiresAt);
      if (isNaN(expiresDate.getTime())) continue;

      if (expiresDate <= threshold) {
        const daysLeft = Math.ceil((expiresDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
        result.push({
          id: row.id,
          title: row.title, // 密文，前端需解密
          expiresAt: row.expiresAt,
          daysLeft,
        });
      }
    }

    // 按剩余天数升序排列（最紧急的在前）
    result.sort((a, b) => a.daysLeft - b.daysLeft);

    console.log('[Vault-Service] 查询过期提醒: userId=%s, daysAhead=%d, 结果数=%d',
      userId, daysAhead, result.length);

    return result;
  }

  // ─── 导出/导入 ───

  /** 导出所有数据（需 masterPassword 解密） */
  async exportAll(userId: string, masterPassword: string, vaultId?: string, plaintext?: boolean): Promise<object> {
    console.info('[Vault-Service] exportAll() 开始 | userId=%s | vaultId=%s | plaintext=%s', userId, vaultId ?? '个人', plaintext ?? false);
    const db = getDb();

    // 获取文件夹：个人视图获取 vaultId 为 null 的，组织视图获取指定 vaultId 的
    let folderWhereCondition;
    if (vaultId) {
      folderWhereCondition = and(eq(folders.userId, userId), eq(folders.vaultId, vaultId));
    } else {
      folderWhereCondition = and(eq(folders.userId, userId), isNull(folders.vaultId));
    }

    const folderRows = await db
      .select()
      .from(folders)
      .where(folderWhereCondition)
      .all();

    // 获取密码项：个人视图获取 vaultId 为 null 的，组织视图获取指定 vaultId 的
    let itemWhereCondition;
    if (vaultId) {
      // 组织密码库：需要验证权限
      this.requireVaultAccess(userId, vaultId, 'view');
      itemWhereCondition = and(eq(vaultItems.vaultId, vaultId), isNull(vaultItems.deletedAt));
    } else {
      itemWhereCondition = and(eq(vaultItems.userId, userId), isNull(vaultItems.vaultId), isNull(vaultItems.deletedAt));
    }

    const itemRows = await db
      .select()
      .from(vaultItems)
      .where(itemWhereCondition)
      .all();

    console.info('[Vault-Service] exportAll() 查询完成 | folders=%d | items=%d | vaultId=%s | plaintext=%s',
      folderRows.length, itemRows.length, vaultId ?? '个人', String(plaintext));

    // 构建文件夹 ID → 名称 映射
    const folderIdToName = new Map<string, string>();
    for (const f of folderRows) {
      folderIdToName.set(f.id, f.name);
    }

    // 解密所有密码项
    const decryptedItems = [];
    for (const row of itemRows) {
      try {
        // 确定解密密钥：有 vaultId 的项优先用 vault key，失败回退到 masterPassword
        let decryptionKey = masterPassword;
        let usedVaultKey = false;
        if (row.vaultId) {
          try {
            const vaultKey = await this.getVaultKey(row.vaultId);
            decryptionKey = vaultKey;
            usedVaultKey = true;
          } catch {
            console.warn('[Export] 获取 vault key 失败，使用 masterPassword | itemId=%s', row.id);
          }
        }

        const tryDecrypt = async (key: string): Promise<{
          title: string; password: string; username?: string; url?: string; notes?: string;
        }> => {
          const encrypted = this.unpackEncrypted(row.title);
          const title = await decryptPipeline(encrypted, key, encrypted.shamirShards.slice(0, 3));

          const passEnc = this.unpackEncrypted(row.password);
          const password = await decryptPipeline(passEnc, key, passEnc.shamirShards.slice(0, 3));

          let username: string | undefined;
          if (row.username) {
            const ue = this.unpackEncrypted(row.username);
            username = await decryptPipeline(ue, key, ue.shamirShards.slice(0, 3));
          }

          let url: string | undefined;
          if (row.url) {
            const ue = this.unpackEncrypted(row.url);
            url = await decryptPipeline(ue, key, ue.shamirShards.slice(0, 3));
          }

          let notes: string | undefined;
          if (row.notes) {
            const ne = this.unpackEncrypted(row.notes);
            notes = await decryptPipeline(ne, key, ne.shamirShards.slice(0, 3));
          }

          return { title, password, username, url, notes };
        };

        let decrypted: Awaited<ReturnType<typeof tryDecrypt>>;
        try {
          decrypted = await tryDecrypt(decryptionKey);
        } catch (decryptErr) {
          // vault key 解密失败，回退到 masterPassword
          if (usedVaultKey) {
            console.info('[Export] vault key 解密失败，回退 masterPassword | itemId=%s', row.id);
            try {
              decrypted = await tryDecrypt(masterPassword);
            } catch {
              throw decryptErr;
            }
          } else {
            throw decryptErr;
          }
        }

        const tags = this.parseTagsSafely(row.tags, row.id);

        decryptedItems.push({
          title: decrypted.title,
          username: decrypted.username,
          password: decrypted.password,
          url: decrypted.url,
          notes: decrypted.notes,
          tags,
          folderName: row.folderId ? (folderIdToName.get(row.folderId) ?? null) : null,
          createdAt: row.createdAt,
        });
      } catch {
        console.warn(`[Export] 跳过解密失败的项: ${row.id}`);
      }
    }

    if (plaintext) {
      // 明文导出：直接返回解密后的数据
      return {
        version: 1,
        encrypted: false,
        sourceVaultId: vaultId ?? null,
        exportedAt: new Date().toISOString(),
        folders: folderRows.map((f) => ({
          name: f.name,
          icon: f.icon,
          color: f.color,
          sortOrder: f.sortOrder,
        })),
        items: decryptedItems,
      };
    }

    // 加密导出：用 masterPassword 重新加密敏感字段
    const encItems = [];
    for (const item of decryptedItems) {
      const encTitle = await encryptPipeline(item.title, masterPassword);
      const encPassword = await encryptPipeline(item.password, masterPassword);
      const encUsername = item.username ? await encryptPipeline(item.username, masterPassword) : null;
      const encUrl = item.url ? await encryptPipeline(item.url, masterPassword) : null;
      const encNotes = item.notes ? await encryptPipeline(item.notes, masterPassword) : null;

      encItems.push({
        title: JSON.stringify(encTitle),
        username: encUsername ? JSON.stringify(encUsername) : null,
        password: JSON.stringify(encPassword),
        url: encUrl ? JSON.stringify(encUrl) : null,
        notes: encNotes ? JSON.stringify(encNotes) : null,
        tags: item.tags,
        folderName: item.folderName,
        createdAt: item.createdAt,
      });
    }

    return {
      version: 2,
      encrypted: true,
      sourceVaultId: vaultId ?? null,
      exportedAt: new Date().toISOString(),
      folders: folderRows.map((f) => ({
        name: f.name,
        icon: f.icon,
        color: f.color,
        sortOrder: f.sortOrder,
      })),
      items: encItems,
    };
  }

  /** 导入数据（重新加密后存入，已存在的项按 title+username 去重更新） */
  async importAll(
    userId: string,
    masterPassword: string,
    data: {
      version?: number;
      encrypted?: boolean;
      folders?: Array<{ name: string; icon?: string; color?: string; sortOrder?: number }>;
      items?: Array<{
        title: string;
        username?: string;
        password: string;
        url?: string;
        notes?: string;
        tags?: string[];
        folderName?: string | null;
      }>;
    },
    vaultId?: string,
  ): Promise<{ foldersImported: number; itemsImported: number; itemsUpdated: number; itemsSkipped: number }> {
    console.info('[Vault-Service] importAll() 开始 | userId=%s | vaultId=%s | folders=%d | items=%d | version=%s',
      userId, vaultId ?? '个人', data.folders?.length ?? 0, data.items?.length ?? 0, data.version ?? 1);
    const db = getDb();
    const now = new Date().toISOString();
    const isEncrypted = data.encrypted === true && (data.version ?? 1) >= 2;

    // 校验导入来源与目标是否匹配
    const sourceVaultId = (data as { sourceVaultId?: string | null }).sourceVaultId;
    const targetIsOrg = !!vaultId;
    const sourceIsOrg = !!sourceVaultId;
    console.info('[Import] 来源校验 | sourceVaultId=%s | targetVaultId=%s | sourceIsOrg=%s | targetIsOrg=%s',
      sourceVaultId ?? 'null', vaultId ?? '个人', sourceIsOrg, targetIsOrg);
    if (sourceIsOrg && !targetIsOrg) {
      console.warn('[Import] 拒绝导入：组织密码库导出的数据不能导入到个人密码库 | sourceVaultId=%s', sourceVaultId);
      throw new Error('ORG_EXPORT_CANNOT_IMPORT_TO_PERSONAL');
    }
    if (sourceIsOrg && targetIsOrg && sourceVaultId !== vaultId) {
      console.info('[Import] 跨组织导入：来源 vaultId=%s → 目标 vaultId=%s，允许但注意数据归属', sourceVaultId, vaultId);
    }

    // 组织密码库导入：验证权限
    if (vaultId) {
      this.requireVaultAccess(userId, vaultId, 'manage');
      console.info('[Vault-Service] importAll() 组织密码库权限验证通过 | vaultId=%s', vaultId);
    }

    // 获取已有文件夹，用于去重
    let folderWhereCondition;
    if (vaultId) {
      // 组织密码库：不限制 userId，因为组织文件夹对所有成员可见
      folderWhereCondition = eq(folders.vaultId, vaultId);
    } else {
      folderWhereCondition = and(eq(folders.userId, userId), isNull(folders.vaultId));
    }

    const existingFolders = await db
      .select()
      .from(folders)
      .where(folderWhereCondition)
      .all();
    const existingFolderNames = new Set(existingFolders.map((f) => f.name));
    console.info('[Import] 已有文件夹 | count=%d | names=%s | vaultId=%s', existingFolders.length, existingFolders.map((f) => f.name).join(','), vaultId ?? '个人');

    // 文件夹名称 → ID 映射（含已有 + 新建）
    const folderNameToId = new Map<string, string>();
    for (const f of existingFolders) {
      folderNameToId.set(f.name, f.id);
    }
    let foldersImported = 0;

    if (data.folders) {
      for (const folder of data.folders) {
        if (!folder.name) continue;
        // 跳过已存在的文件夹
        if (existingFolderNames.has(folder.name)) {
          console.info('[Import] 文件夹已存在，跳过: %s', folder.name);
          continue;
        }
        const id = generateId();
        await db.insert(folders).values({
          id,
          userId,
          vaultId: vaultId ?? null,
          name: folder.name,
          icon: folder.icon ?? 'folder',
          color: folder.color ?? '#1a237e',
          sortOrder: folder.sortOrder ?? 0,
          createdAt: now,
          updatedAt: now,
        });
        folderNameToId.set(folder.name, id);
        existingFolderNames.add(folder.name);
        foldersImported++;
      }
    }

    // 获取已有密码项，用于去重
    let existingItemsCondition;
    if (vaultId) {
      existingItemsCondition = and(eq(vaultItems.vaultId, vaultId), isNull(vaultItems.deletedAt));
    } else {
      existingItemsCondition = and(eq(vaultItems.userId, userId), isNull(vaultItems.vaultId), isNull(vaultItems.deletedAt));
    }

    const existingItems = await db
      .select({ id: vaultItems.id, title: vaultItems.title, username: vaultItems.username })
      .from(vaultItems)
      .where(existingItemsCondition)
      .all();
    console.info('[Import] 已有密码项 | count=%d | vaultId=%s', existingItems.length, vaultId ?? '个人');

    // 获取 vault key（如果导入到组织密码库）
    let vaultKey: string | null = null;
    if (vaultId) {
      try {
        vaultKey = await this.getVaultKey(vaultId);
        console.info('[Import] 获取 vault key 成功 | vaultId=%s', vaultId);
      } catch (err) {
        console.warn('[Import] 获取 vault key 失败 | vaultId=%s | error=%s', vaultId, err instanceof Error ? err.message : String(err));
      }
    }

    // 构建去重 key 集合：需要解密已有项的 title 和 username 来比较
    const existingItemKeys = new Map<string, string>(); // key "title::username" → itemId
    let decryptSuccessCount = 0;
    let decryptFailCount = 0;
    for (const row of existingItems) {
      try {
        // 确定解密密钥：组织密码项用 vault key，个人项用 masterPassword
        const decryptKey = vaultKey || masterPassword;
        const titlePacket = this.unpackEncrypted(row.title);
        let decTitle = '';
        try {
          decTitle = await decryptPipeline(titlePacket, decryptKey, titlePacket.shamirShards.slice(0, 3));
        } catch {
          // vault key 解密失败，回退到 masterPassword
          if (vaultKey) {
            console.info('[Import] vault key 解密 title 失败，回退 masterPassword | itemId=%s', row.id);
            decTitle = await decryptPipeline(titlePacket, masterPassword, titlePacket.shamirShards.slice(0, 3));
          } else {
            throw new Error('解密失败');
          }
        }

        let decUsername = '';
        if (row.username) {
          const uPacket = this.unpackEncrypted(row.username);
          try {
            decUsername = await decryptPipeline(uPacket, decryptKey, uPacket.shamirShards.slice(0, 3));
          } catch {
            if (vaultKey) {
              console.info('[Import] vault key 解密 username 失败，回退 masterPassword | itemId=%s', row.id);
              decUsername = await decryptPipeline(uPacket, masterPassword, uPacket.shamirShards.slice(0, 3));
            } else {
              throw new Error('解密失败');
            }
          }
        }
        const key = `${decTitle}::${decUsername}`;
        existingItemKeys.set(key, row.id);
        decryptSuccessCount++;
      } catch (err) {
        decryptFailCount++;
        console.warn('[Import] 解密已有项失败，跳过去重 | itemId=%s | error=%s', row.id, err instanceof Error ? err.message : String(err));
      }
    }
    console.info('[Import] 去重 key 构建完成 | success=%d | fail=%d | total=%d | vaultId=%s', decryptSuccessCount, decryptFailCount, existingItems.length, vaultId ?? '个人');

    let itemsImported = 0;
    let itemsUpdated = 0;
    let itemsSkipped = 0;

    if (data.items) {
      for (const item of data.items) {
        if (!item.title || !item.password) continue;

        try {
          // 解密导入项的字段（v2 格式需要先解密）
          let decTitle: string;
          let decUsername: string | undefined;
          let decPassword: string;
          let decUrl: string | undefined;
          let decNotes: string | undefined;

          if (isEncrypted) {
            console.info('[Import] 处理加密格式项 | title=%s | vaultId=%s', item.title?.substring(0, 30), vaultId ?? '个人');
            // v2 加密格式：字段是 JSON 序列化的 EncryptedPacket
            const titlePacket = this.unpackEncrypted(item.title);
            decTitle = await decryptPipeline(titlePacket, masterPassword, titlePacket.shamirShards.slice(0, 3));

            const passPacket = this.unpackEncrypted(item.password);
            decPassword = await decryptPipeline(passPacket, masterPassword, passPacket.shamirShards.slice(0, 3));

            if (item.username) {
              const packet = this.unpackEncrypted(item.username);
              decUsername = await decryptPipeline(packet, masterPassword, packet.shamirShards.slice(0, 3));
            }
            if (item.url) {
              const packet = this.unpackEncrypted(item.url);
              decUrl = await decryptPipeline(packet, masterPassword, packet.shamirShards.slice(0, 3));
            }
            if (item.notes) {
              const packet = this.unpackEncrypted(item.notes);
              decNotes = await decryptPipeline(packet, masterPassword, packet.shamirShards.slice(0, 3));
            }
          } else {
            // v1 明文格式
            decTitle = item.title;
            decPassword = item.password;
            decUsername = item.username;
            decUrl = item.url;
            decNotes = item.notes;
          }

          const dedupeKey = `${decTitle}::${decUsername ?? ''}`;

          // 确定加密密钥：组织密码库用 vault key，个人用 masterPassword
          const encryptKey = vaultKey || masterPassword;
          console.info('[Import] 处理项 | title=%s | dedupeKey=%s | encryptKey=%s | vaultId=%s',
            decTitle.substring(0, 20), dedupeKey.substring(0, 30), vaultKey ? 'vaultKey' : 'masterPassword', vaultId ?? '个人');

          // 重建文件夹关联：通过名称匹配到 ID
          const newFolderId = item.folderName
            ? (folderNameToId.get(item.folderName) ?? null)
            : null;

          if (existingItemKeys.has(dedupeKey)) {
            // 已存在：更新
            const existingId = existingItemKeys.get(dedupeKey)!;
            const encTitle = await encryptPipeline(decTitle, encryptKey);
            const encPassword = await encryptPipeline(decPassword, encryptKey);

            const updates: Record<string, unknown> = {
              updatedAt: now,
              title: JSON.stringify(encTitle),
              password: JSON.stringify(encPassword),
              salt: encTitle.salt,
              aesIv: encTitle.aesIv,
              aesAuthTag: encTitle.aesAuthTag,
              serpentIv: encTitle.serpentIv,
              hmacSignature: encTitle.hmacSignature,
              folderId: newFolderId,
            };

            if (decUsername !== undefined) {
              updates.username = decUsername
                ? JSON.stringify(await encryptPipeline(decUsername, encryptKey))
                : null;
            }
            if (decUrl !== undefined) {
              updates.url = decUrl
                ? JSON.stringify(await encryptPipeline(decUrl, encryptKey))
                : null;
            }
            if (decNotes !== undefined) {
              updates.notes = decNotes
                ? JSON.stringify(await encryptPipeline(decNotes, encryptKey))
                : null;
            }
            if (item.tags !== undefined) {
              updates.tags = JSON.stringify(item.tags);
            }

            await db.update(vaultItems).set(updates).where(eq(vaultItems.id, existingId));
            itemsUpdated++;
            console.info('[Import] 更新已有项: %s (id=%s)', decTitle, existingId);
          } else {
            // 不存在：创建新项
            const encTitle = await encryptPipeline(decTitle, encryptKey);
            const encPassword = await encryptPipeline(decPassword, encryptKey);

            const id = generateId();

            await db.insert(vaultItems).values({
              id,
              userId,
              vaultId: vaultId ?? null,
              folderId: newFolderId,
              title: JSON.stringify(encTitle),
              username: decUsername
                ? JSON.stringify(await encryptPipeline(decUsername, encryptKey))
                : null,
              password: JSON.stringify(encPassword),
              url: decUrl
                ? JSON.stringify(await encryptPipeline(decUrl, encryptKey))
                : null,
              notes: decNotes
                ? JSON.stringify(await encryptPipeline(decNotes, encryptKey))
                : null,
              tags: item.tags ? JSON.stringify(item.tags) : null,
              encryptionVersion: 1,
              salt: encTitle.salt,
              aesIv: encTitle.aesIv,
              aesAuthTag: encTitle.aesAuthTag,
              serpentIv: encTitle.serpentIv,
              hmacSignature: encTitle.hmacSignature,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            });

            existingItemKeys.set(dedupeKey, id);
            itemsImported++;
          }
        } catch (err) {
          console.warn('[Import] 跳过导入失败的项 | title=%s | error=%s | vaultId=%s', item.title?.substring(0, 30), err instanceof Error ? err.message : String(err), vaultId ?? '个人');
          itemsSkipped++;
        }
      }
    }

    return { foldersImported, itemsImported, itemsUpdated, itemsSkipped };
  }

  // ─── 批量操作 ───

  /** 批量删除密码项（软删除） */
  async batchDelete(userId: string, itemIds: string[]): Promise<{ deleted: number; failed: number; errors: string[] }> {
    console.info('[Vault-Service] batchDelete() | userId=%s | count=%d', userId, itemIds.length);
    const db = getDb();
    let deleted = 0;
    const errors: string[] = [];

    for (const id of itemIds) {
      try {
        const existing = db.select({ userId: vaultItems.userId, vaultId: vaultItems.vaultId })
          .from(vaultItems).where(and(eq(vaultItems.id, id), isNull(vaultItems.deletedAt))).limit(1).get();
        if (!existing) {
          errors.push(`项 ${id} 不存在`);
          continue;
        }

        // 权限检查
        if (existing.vaultId) {
          this.requireVaultAccess(userId, existing.vaultId, 'manage');
        } else if (existing.userId !== userId) {
          errors.push(`项 ${id} 无权删除`);
          continue;
        }

        const deleteCondition = existing.vaultId
          ? and(eq(vaultItems.id, id), eq(vaultItems.vaultId, existing.vaultId))
          : and(eq(vaultItems.id, id), eq(vaultItems.userId, userId));

        await db.update(vaultItems).set({ deletedAt: new Date().toISOString() }).where(deleteCondition);
        deleted++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`项 ${id}: ${msg}`);
      }
    }

    console.info('[Vault-Service] batchDelete() 完成 | deleted=%d | failed=%d', deleted, errors.length);
    return { deleted, failed: errors.length, errors };
  }

  /** 批量移动到文件夹 */
  async batchMoveToFolder(userId: string, itemIds: string[], folderId: string | null): Promise<{ moved: number; failed: number; errors: string[] }> {
    console.info('[Vault-Service] batchMoveToFolder() | userId=%s | count=%d | folderId=%s', userId, itemIds.length, folderId ?? '未分类');
    const db = getDb();
    const now = new Date().toISOString();
    let moved = 0;
    const errors: string[] = [];

    for (const id of itemIds) {
      try {
        const existing = db.select({ userId: vaultItems.userId, vaultId: vaultItems.vaultId })
          .from(vaultItems).where(and(eq(vaultItems.id, id), isNull(vaultItems.deletedAt))).limit(1).get();
        if (!existing) {
          errors.push(`项 ${id} 不存在`);
          continue;
        }

        // 权限检查
        if (existing.vaultId) {
          this.requireVaultAccess(userId, existing.vaultId, 'edit');
        } else if (existing.userId !== userId) {
          errors.push(`项 ${id} 无权编辑`);
          continue;
        }

        await db.update(vaultItems).set({ folderId, updatedAt: now }).where(eq(vaultItems.id, id));
        moved++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`项 ${id}: ${msg}`);
      }
    }

    console.info('[Vault-Service] batchMoveToFolder() 完成 | moved=%d | failed=%d', moved, errors.length);
    return { moved, failed: errors.length, errors };
  }

  /** 批量添加标签（合并，不覆盖已有标签） */
  async batchAddTags(userId: string, itemIds: string[], tagsToAdd: string[]): Promise<{ updated: number; failed: number; errors: string[] }> {
    console.info('[Vault-Service] batchAddTags() | userId=%s | count=%d | tags=%s', userId, itemIds.length, JSON.stringify(tagsToAdd));
    const db = getDb();
    const now = new Date().toISOString();
    let updated = 0;
    const errors: string[] = [];

    for (const id of itemIds) {
      try {
        const existing = db.select({ userId: vaultItems.userId, vaultId: vaultItems.vaultId, tags: vaultItems.tags })
          .from(vaultItems).where(and(eq(vaultItems.id, id), isNull(vaultItems.deletedAt))).limit(1).get();
        if (!existing) {
          errors.push(`项 ${id} 不存在`);
          continue;
        }

        // 权限检查
        if (existing.vaultId) {
          this.requireVaultAccess(userId, existing.vaultId, 'edit');
        } else if (existing.userId !== userId) {
          errors.push(`项 ${id} 无权编辑`);
          continue;
        }

        const currentTags = this.parseTagsSafely(existing.tags, id);
        const mergedTags = [...new Set([...currentTags, ...tagsToAdd])];

        await db.update(vaultItems).set({ tags: JSON.stringify(mergedTags), updatedAt: now }).where(eq(vaultItems.id, id));
        updated++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`项 ${id}: ${msg}`);
      }
    }

    console.info('[Vault-Service] batchAddTags() 完成 | updated=%d | failed=%d', updated, errors.length);
    return { updated, failed: errors.length, errors };
  }

  /** 批量移除标签 */
  async batchRemoveTags(userId: string, itemIds: string[], tagsToRemove: string[]): Promise<{ updated: number; failed: number; errors: string[] }> {
    console.info('[Vault-Service] batchRemoveTags() | userId=%s | count=%d | tags=%s', userId, itemIds.length, JSON.stringify(tagsToRemove));
    const db = getDb();
    const now = new Date().toISOString();
    let updated = 0;
    const errors: string[] = [];
    const removeSet = new Set(tagsToRemove.map(t => t.toLowerCase()));

    for (const id of itemIds) {
      try {
        const existing = db.select({ userId: vaultItems.userId, vaultId: vaultItems.vaultId, tags: vaultItems.tags })
          .from(vaultItems).where(and(eq(vaultItems.id, id), isNull(vaultItems.deletedAt))).limit(1).get();
        if (!existing) {
          errors.push(`项 ${id} 不存在`);
          continue;
        }

        // 权限检查
        if (existing.vaultId) {
          this.requireVaultAccess(userId, existing.vaultId, 'edit');
        } else if (existing.userId !== userId) {
          errors.push(`项 ${id} 无权编辑`);
          continue;
        }

        const currentTags = this.parseTagsSafely(existing.tags, id);
        const filteredTags = currentTags.filter(t => !removeSet.has(t.toLowerCase()));

        await db.update(vaultItems).set({ tags: JSON.stringify(filteredTags), updatedAt: now }).where(eq(vaultItems.id, id));
        updated++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`项 ${id}: ${msg}`);
      }
    }

    console.info('[Vault-Service] batchRemoveTags() 完成 | updated=%d | failed=%d', updated, errors.length);
    return { updated, failed: errors.length, errors };
  }

  /** 批量移动到密码库（需要重新加密，因为不同密码库使用不同密钥） */
  async batchMoveToVault(userId: string, itemIds: string[], targetVaultId: string | null, masterPassword: string): Promise<{ moved: number; failed: number; errors: string[] }> {
    console.info('[Vault-Service] batchMoveToVault() | userId=%s | count=%d | targetVaultId=%s', userId, itemIds.length, targetVaultId ?? 'personal');
    const db = getDb();
    let moved = 0;
    const errors: string[] = [];

    // 验证目标密码库权限
    if (targetVaultId) {
      this.requireVaultAccess(userId, targetVaultId, 'edit');
    }

    for (const id of itemIds) {
      try {
        const existing = db.select({
          userId: vaultItems.userId, vaultId: vaultItems.vaultId,
          title: vaultItems.title, username: vaultItems.username,
          password: vaultItems.password, url: vaultItems.url,
          notes: vaultItems.notes, tags: vaultItems.tags,
          folderId: vaultItems.folderId, expiresAt: vaultItems.expiresAt,
          encryptionVersion: vaultItems.encryptionVersion,
          salt: vaultItems.salt, aesIv: vaultItems.aesIv,
          aesAuthTag: vaultItems.aesAuthTag, serpentIv: vaultItems.serpentIv,
          hmacSignature: vaultItems.hmacSignature,
        }).from(vaultItems).where(and(eq(vaultItems.id, id), isNull(vaultItems.deletedAt))).limit(1).get();
        if (!existing) {
          errors.push(`项 ${id} 不存在`);
          continue;
        }

        // 源密码库权限检查
        if (existing.vaultId) {
          this.requireVaultAccess(userId, existing.vaultId, 'edit');
        } else if (existing.userId !== userId) {
          errors.push(`项 ${id} 无权编辑`);
          continue;
        }

        // 同一密码库无需移动
        if (existing.vaultId === targetVaultId) {
          moved++;
          continue;
        }

        // 解密源数据
        const sourceKey = existing.vaultId
          ? (await this.getVaultKey(existing.vaultId).catch(() => null)) ?? masterPassword
          : masterPassword;

        const titlePacket = this.unpackEncrypted(existing.title);
        const decryptedTitle = await decryptPipeline(titlePacket, sourceKey, titlePacket.shamirShards.slice(0, 3));
        const passPacket = this.unpackEncrypted(existing.password);
        const decryptedPassword = await decryptPipeline(passPacket, sourceKey, passPacket.shamirShards.slice(0, 3));
        let decryptedUsername: string | null = null;
        if (existing.username) {
          const packet = this.unpackEncrypted(existing.username);
          decryptedUsername = await decryptPipeline(packet, sourceKey, packet.shamirShards.slice(0, 3));
        }
        let decryptedUrl: string | null = null;
        if (existing.url) {
          const packet = this.unpackEncrypted(existing.url);
          decryptedUrl = await decryptPipeline(packet, sourceKey, packet.shamirShards.slice(0, 3));
        }
        let decryptedNotes: string | null = null;
        if (existing.notes) {
          const packet = this.unpackEncrypted(existing.notes);
          decryptedNotes = await decryptPipeline(packet, sourceKey, packet.shamirShards.slice(0, 3));
        }

        // 用目标密码库密钥重新加密
        const targetKey = targetVaultId
          ? (await this.getVaultKey(targetVaultId).catch(() => null)) ?? masterPassword
          : masterPassword;

        const encTitle = await encryptPipeline(decryptedTitle, targetKey);
        const encPassword = await encryptPipeline(decryptedPassword, targetKey);
        const encUsername = decryptedUsername ? await encryptPipeline(decryptedUsername, targetKey) : null;
        const encUrl = decryptedUrl ? await encryptPipeline(decryptedUrl, targetKey) : null;
        const encNotes = decryptedNotes ? await encryptPipeline(decryptedNotes, targetKey) : null;

        const now = new Date().toISOString();
        await db.update(vaultItems).set({
          vaultId: targetVaultId,
          title: this.packEncrypted(encTitle),
          username: encUsername ? this.packEncrypted(encUsername) : null,
          password: this.packEncrypted(encPassword),
          url: encUrl ? this.packEncrypted(encUrl) : null,
          notes: encNotes ? this.packEncrypted(encNotes) : null,
          salt: encPassword.salt,
          aesIv: encPassword.aesIv,
          aesAuthTag: encPassword.aesAuthTag,
          serpentIv: encPassword.serpentIv,
          hmacSignature: encPassword.hmacSignature,
          folderId: null, // 移动到新密码库时清除文件夹关联
          updatedAt: now,
        }).where(eq(vaultItems.id, id));

        moved++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`项 ${id}: ${msg}`);
      }
    }

    console.info('[Vault-Service] batchMoveToVault() 完成 | moved=%d | failed=%d', moved, errors.length);
    return { moved, failed: errors.length, errors };
  }

  /** 批量恢复已软删除的密码项 */
  async batchRestore(userId: string, itemIds: string[]): Promise<{ restored: number; failed: number; errors: string[] }> {
    console.info('[Vault-Service] batchRestore() | userId=%s | count=%d', userId, itemIds.length);
    const db = getDb();
    let restored = 0;
    const errors: string[] = [];

    for (const id of itemIds) {
      try {
        const existing = db.select({ userId: vaultItems.userId, vaultId: vaultItems.vaultId })
          .from(vaultItems).where(eq(vaultItems.id, id)).limit(1).get();
        if (!existing) {
          errors.push(`项 ${id} 不存在`);
          continue;
        }
        if (!existing.userId) continue; // 已硬删除的数据

        // 权限检查
        if (existing.vaultId) {
          this.requireVaultAccess(userId, existing.vaultId, 'manage');
        } else if (existing.userId !== userId) {
          errors.push(`项 ${id} 无权恢复`);
          continue;
        }

        await db.update(vaultItems).set({ deletedAt: null, updatedAt: new Date().toISOString() }).where(eq(vaultItems.id, id));
        restored++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`项 ${id}: ${msg}`);
      }
    }

    console.info('[Vault-Service] batchRestore() 完成 | restored=%d | failed=%d', restored, errors.length);
    return { restored, failed: errors.length, errors };
  }

  /** 将 EncryptedPacket 序列化为 JSON 字符串存储 */
  private packEncrypted(packet: EncryptedPacket): string {
    return JSON.stringify(packet);
  }

  /** 从 JSON 字符串反序列化 EncryptedPacket */
  private unpackEncrypted(packed: string): EncryptedPacket {
    return JSON.parse(packed) as EncryptedPacket;
  }

  /**
   * 将旧项（用 masterPassword 加密的）重新用 vault key 加密
   * 接收已解密的明文字段，用 vault key 重新加密后更新数据库
   */
  private async reEncryptItemWithVaultKey(
    itemId: string,
    vaultKey: string,
    plaintext: { title: string; password: string; username?: string; url?: string; notes?: string },
  ): Promise<void> {
    const db = getDb();

    try {
      const encryptedPassword = await encryptPipeline(plaintext.password, vaultKey);
      const encryptedTitle = await encryptPipeline(plaintext.title, vaultKey);

      const updates: Record<string, unknown> = {
        title: this.packEncrypted(encryptedTitle),
        password: this.packEncrypted(encryptedPassword),
        salt: encryptedPassword.salt,
        aesIv: encryptedPassword.aesIv,
        aesAuthTag: encryptedPassword.aesAuthTag,
        serpentIv: encryptedPassword.serpentIv,
        hmacSignature: encryptedPassword.hmacSignature,
        updatedAt: new Date().toISOString(),
      };

      if (plaintext.username) {
        const enc = await encryptPipeline(plaintext.username, vaultKey);
        updates.username = this.packEncrypted(enc);
      }
      if (plaintext.url) {
        const enc = await encryptPipeline(plaintext.url, vaultKey);
        updates.url = this.packEncrypted(enc);
      }
      if (plaintext.notes) {
        const enc = await encryptPipeline(plaintext.notes, vaultKey);
        updates.notes = this.packEncrypted(enc);
      }

      await db.update(vaultItems).set(updates).where(eq(vaultItems.id, itemId));
      console.info('[Vault-Service] reEncryptItemWithVaultKey: 旧项已用 vault key 重新加密 | itemId=%s', itemId);
    } catch (err) {
      console.error('[Vault-Service] reEncryptItemWithVaultKey: 失败 | itemId=%s | error=%s', itemId, err instanceof Error ? err.message : String(err));
    }
  }
}

export const vaultService = new VaultService();