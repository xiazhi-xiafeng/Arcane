import { getDb } from '../config/database.js';
import { vaultItems } from '../models/schema.js';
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
}

export interface VaultItemOutput {
  id: string;
  title: string;
  username?: string;
  password: string;
  url?: string;
  notes?: string;
  tags: string[];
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
    options: { page?: number; limit?: number; search?: string; tag?: string },
  ): Promise<{ items: VaultItemOutput[]; total: number }> {
    const db = getDb();
    const page = options.page || 1;
    const limit = options.limit || 20;
    const offset = (page - 1) * limit;

    let query = db
      .select()
      .from(vaultItems)
      .where(and(eq(vaultItems.userId, userId), isNull(vaultItems.deletedAt)));

    const allRows = await query;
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
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
      total,
    };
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

    // 使用存储的 Shamir 分片解密
    const userRows = await db
      .select()
      .from(require('../models/schema.js').users)
      .where(eq(require('../models/schema.js').users.id, userId))
      .limit(1);

    const shards: string[] = userRows[0]
      ? JSON.parse(userRows[0].shamirShards)
      : passwordPacket.shamirShards;

    try {
      const decryptedPassword = await decryptPipeline(
        passwordPacket,
        masterPassword,
        shards.slice(0, 3),
      );

      const decryptedTitle = await decryptPipeline(
        this.unpackEncrypted(row.title),
        masterPassword,
        shards.slice(0, 3),
      );

      return {
        id: row.id,
        title: decryptedTitle,
        password: decryptedPassword,
        tags: this.parseTagsSafely(row.tags, row.id),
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