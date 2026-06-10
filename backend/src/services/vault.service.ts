import { getDb } from '../config/database.js';
import { vaultItems, folders } from '../models/schema.js';
import { eq, and, isNull } from 'drizzle-orm';
import { generateId } from '../config/jwt.js';
import { encryptPipeline, decryptPipeline } from '../crypto/index.js';
import type { EncryptedPacket } from '../crypto/index.js';

export interface CreateVaultItemInput {
  title: string;
  username?: string;
  password: string;
  url?: string;
  notes?: string;
  tags?: string[];
  folderId?: string | null;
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
  createdAt: string;
  updatedAt: string;
}

export class VaultService {
  async create(
    userId: string,
    masterPassword: string,
    input: CreateVaultItemInput,
  ): Promise<{ id: string }> {
    const db = getDb();
    const id = generateId();
    const now = new Date().toISOString();

    // 5层加密密码
    const encryptedPassword = await encryptPipeline(input.password, masterPassword);
    // 加密标题
    const encryptedTitle = await encryptPipeline(input.title, masterPassword);
    // 加密用户名
    const encryptedUsername = input.username
      ? await encryptPipeline(input.username, masterPassword)
      : null;
    // 加密 URL
    const encryptedUrl = input.url
      ? await encryptPipeline(input.url, masterPassword)
      : null;
    // 加密备注
    const encryptedNotes = input.notes
      ? await encryptPipeline(input.notes, masterPassword)
      : null;

    await db.insert(vaultItems).values({
      id,
      userId,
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
      createdAt: now,
      updatedAt: now,
    });

    return { id };
  }

  async list(
    userId: string,
    options: { page?: number; limit?: number; search?: string; tag?: string; folderId?: string },
  ): Promise<{ items: VaultItemOutput[]; total: number }> {
    const db = getDb();
    const page = options.page || 1;
    const limit = options.limit || 20;
    const offset = (page - 1) * limit;

    const conditions = [eq(vaultItems.userId, userId), isNull(vaultItems.deletedAt)];

    // 文件夹筛选
    if (options.folderId) {
      if (options.folderId === '__uncategorized__') {
        conditions.push(isNull(vaultItems.folderId));
      } else {
        conditions.push(eq(vaultItems.folderId, options.folderId));
      }
    }

    const allRows = await db
      .select()
      .from(vaultItems)
      .where(and(...conditions));
    // 简单分页（加密数据无法在数据库层面搜索）
    const total = allRows.length;
    const paged = allRows.slice(offset, offset + limit);

    // 返回密文（不解密 - 前端可能只显示元数据）
    return {
      items: paged.map((row) => ({
        id: row.id,
        title: row.title, // 加密的 - 前端需要解密
        username: row.username || undefined,
        password: row.password, // 加密的
        url: row.url || undefined,
        notes: row.notes || undefined,
        tags: this.parseTagsSafely(row.tags, row.id),
        folderId: row.folderId ?? null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
      total,
    };
  }

  async getTags(userId: string): Promise<string[]> {
    const db = getDb();
    const rows = await db
      .select({ tags: vaultItems.tags })
      .from(vaultItems)
      .where(and(eq(vaultItems.userId, userId), isNull(vaultItems.deletedAt)));

    const tagSet = new Set<string>();
    for (const row of rows) {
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
    const db = getDb();
    const rows = await db
      .select()
      .from(vaultItems)
      .where(
        and(
          eq(vaultItems.id, id),
          eq(vaultItems.userId, userId),
          isNull(vaultItems.deletedAt),
        ),
      )
      .limit(1);

    if (rows.length === 0) {
      throw new Error('VAULT_NOT_FOUND');
    }

    const row = rows[0];
    const passwordPacket = this.unpackEncrypted(row.password);

    try {
      // 使用加密数据包内自带的 Shamir 分片进行密钥一致性验证
      const decryptedPassword = await decryptPipeline(
        passwordPacket,
        masterPassword,
        passwordPacket.shamirShards.slice(0, 3),
      );

      const titlePacket = this.unpackEncrypted(row.title);
      const decryptedTitle = await decryptPipeline(
        titlePacket,
        masterPassword,
        titlePacket.shamirShards.slice(0, 3),
      );

      return {
        id: row.id,
        title: decryptedTitle,
        password: decryptedPassword,
        tags: this.parseTagsSafely(row.tags, row.id),
        folderId: row.folderId ?? null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    } catch {
      throw new Error('VAULT_DECRYPT_FAILED');
    }
  }

  async update(
    id: string,
    userId: string,
    masterPassword: string,
    input: Partial<CreateVaultItemInput>,
  ): Promise<void> {
    const db = getDb();
    const now = new Date().toISOString();

    const updates: Record<string, unknown> = { updatedAt: now };

    if (input.password) {
      const encrypted = await encryptPipeline(input.password, masterPassword);
      updates.password = this.packEncrypted(encrypted);
      updates.salt = encrypted.salt;
      updates.aesIv = encrypted.aesIv;
      updates.aesAuthTag = encrypted.aesAuthTag;
      updates.serpentIv = encrypted.serpentIv;
      updates.hmacSignature = encrypted.hmacSignature;
    }
    if (input.title) {
      const encrypted = await encryptPipeline(input.title, masterPassword);
      updates.title = this.packEncrypted(encrypted);
    }
    if (input.username !== undefined) {
      updates.username = input.username
        ? this.packEncrypted(await encryptPipeline(input.username, masterPassword))
        : null;
    }
    if (input.url !== undefined) {
      updates.url = input.url
        ? this.packEncrypted(await encryptPipeline(input.url, masterPassword))
        : null;
    }
    if (input.notes !== undefined) {
      updates.notes = input.notes
        ? this.packEncrypted(await encryptPipeline(input.notes, masterPassword))
        : null;
    }
    if (input.folderId !== undefined) {
      updates.folderId = input.folderId;
    }
    if (input.tags !== undefined) {
      updates.tags = JSON.stringify(input.tags);
    }

    await db
      .update(vaultItems)
      .set(updates)
      .where(
        and(eq(vaultItems.id, id), eq(vaultItems.userId, userId)),
      );
  }

  async delete(id: string, userId: string): Promise<void> {
    const db = getDb();
    await db
      .update(vaultItems)
      .set({ deletedAt: new Date().toISOString() })
      .where(
        and(eq(vaultItems.id, id), eq(vaultItems.userId, userId)),
      );
  }

  // ─── 导出/导入 ───

  /** 导出所有数据（需 masterPassword 解密） */
  async exportAll(userId: string, masterPassword: string): Promise<object> {
    const db = getDb();

    // 获取所有文件夹（明文，不需要解密）
    const folderRows = await db
      .select()
      .from(folders)
      .where(eq(folders.userId, userId))
      .all();

    // 获取所有未删除的密码项
    const itemRows = await db
      .select()
      .from(vaultItems)
      .where(and(eq(vaultItems.userId, userId), isNull(vaultItems.deletedAt)))
      .all();

    // 构建文件夹 ID → 名称 映射
    const folderIdToName = new Map<string, string>();
    for (const f of folderRows) {
      folderIdToName.set(f.id, f.name);
    }

    // 解密所有密码项
    const items = [];
    for (const row of itemRows) {
      try {
        const encrypted = this.unpackEncrypted(row.title);
        const shards = encrypted.shamirShards.slice(0, 3);
        const title = await decryptPipeline(encrypted, masterPassword, shards);

        const passEnc = this.unpackEncrypted(row.password);
        const passShards = passEnc.shamirShards.slice(0, 3);
        const password = await decryptPipeline(passEnc, masterPassword, passShards);

        let username: string | undefined;
        if (row.username) {
          const ue = this.unpackEncrypted(row.username);
          username = await decryptPipeline(ue, masterPassword, ue.shamirShards.slice(0, 3));
        }

        let url: string | undefined;
        if (row.url) {
          const ue = this.unpackEncrypted(row.url);
          url = await decryptPipeline(ue, masterPassword, ue.shamirShards.slice(0, 3));
        }

        let notes: string | undefined;
        if (row.notes) {
          const ne = this.unpackEncrypted(row.notes);
          notes = await decryptPipeline(ne, masterPassword, ne.shamirShards.slice(0, 3));
        }

        const tags = this.parseTagsSafely(row.tags, row.id);

        items.push({
          title,
          username,
          password,
          url,
          notes,
          tags,
          folderName: row.folderId ? (folderIdToName.get(row.folderId) ?? null) : null,
          createdAt: row.createdAt,
        });
      } catch {
        console.warn(`[Export] 跳过解密失败的项: ${row.id}`);
      }
    }

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      folders: folderRows.map((f) => ({
        name: f.name,
        icon: f.icon,
        color: f.color,
        sortOrder: f.sortOrder,
      })),
      items,
    };
  }

  /** 导入数据（重新加密后存入） */
  async importAll(
    userId: string,
    masterPassword: string,
    data: { folders?: Array<{ name: string; icon?: string; color?: string; sortOrder?: number }>; items?: Array<{ title: string; username?: string; password: string; url?: string; notes?: string; tags?: string[]; folderName?: string | null }> },
  ): Promise<{ foldersImported: number; itemsImported: number }> {
    const db = getDb();
    const now = new Date().toISOString();

    // 文件夹名称 → 新 ID 映射
    const folderNameToId = new Map<string, string>();
    let foldersImported = 0;

    if (data.folders) {
      for (const folder of data.folders) {
        if (!folder.name) continue;
        const id = generateId();
        await db.insert(folders).values({
          id,
          userId,
          name: folder.name,
          icon: folder.icon ?? 'folder',
          color: folder.color ?? '#1a237e',
          sortOrder: folder.sortOrder ?? 0,
          createdAt: now,
          updatedAt: now,
        });
        folderNameToId.set(folder.name, id);
        foldersImported++;
      }
    }

    let itemsImported = 0;

    if (data.items) {
      for (const item of data.items) {
        if (!item.title || !item.password) continue;

        try {
          // 重新加密
          const encTitle = await encryptPipeline(item.title, masterPassword);
          const encPassword = await encryptPipeline(item.password, masterPassword);

          const id = generateId();

          // 重建文件夹关联：通过名称匹配到新 ID
          const newFolderId = item.folderName
            ? (folderNameToId.get(item.folderName) ?? null)
            : null;

          await db.insert(vaultItems).values({
            id,
            userId,
            folderId: newFolderId,
            title: JSON.stringify(encTitle),
            username: item.username
              ? JSON.stringify(await encryptPipeline(item.username, masterPassword))
              : null,
            password: JSON.stringify(encPassword),
            url: item.url
              ? JSON.stringify(await encryptPipeline(item.url, masterPassword))
              : null,
            notes: item.notes
              ? JSON.stringify(await encryptPipeline(item.notes, masterPassword))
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

          itemsImported++;
        } catch (err) {
          console.warn(`[Import] 跳过导入失败的项: "${item.title}"`, err);
        }
      }
    }

    return { foldersImported, itemsImported };
  }

  /** 将 EncryptedPacket 序列化为 JSON 字符串存储 */
  private packEncrypted(packet: EncryptedPacket): string {
    return JSON.stringify(packet);
  }

  /** 从 JSON 字符串反序列化 EncryptedPacket */
  private unpackEncrypted(packed: string): EncryptedPacket {
    return JSON.parse(packed) as EncryptedPacket;
  }
}

export const vaultService = new VaultService();