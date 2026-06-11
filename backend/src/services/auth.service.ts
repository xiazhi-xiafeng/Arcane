import { getDb } from '../config/database.js';
import { users } from '../models/schema.js';
import { eq } from 'drizzle-orm';
import { generateId } from '../config/jwt.js';
import {
  hashPassword,
  verifyPassword,
  splitSecret,
} from '../crypto/index.js';

export interface RegisterInput {
  masterPassword: string;
  passwordHint?: string;
}

export interface LoginResult {
  userId: string;
  requires2FA: boolean;
}

export class AuthService {
  async register(input: RegisterInput): Promise<LoginResult> {
    console.info('[Auth-Service] register() 开始 | hasHint=%s', !!input.passwordHint);
    const db = getDb();
    const id = generateId();
    const now = new Date().toISOString();

    console.info('[Auth-Service] register() Argon2id 哈希主密码 | userId=%s', id);
    // Argon2id 哈希主密码
    const { hash, salt } = await hashPassword(input.masterPassword);

    console.info('[Auth-Service] register() 生成 Shamir 分片 | userId=%s', id);
    // 生成 Shamir 分片
    const dummyKey = Buffer.from(input.masterPassword).subarray(0, 32);
    const shards = splitSecret(dummyKey, 5, 3);

    console.info('[Auth-Service] register() 写入数据库 | userId=%s', id);
    await db.insert(users).values({
      id,
      masterPasswordHash: hash,
      masterPasswordSalt: salt,
      passwordHint: input.passwordHint || null,
      twoFactorEnabled: 0,
      shamirShards: JSON.stringify(shards),
      shamirThreshold: 3,
      createdAt: now,
      updatedAt: now,
    });

    console.info('[Auth-Service] register() 完成 | userId=%s', id);
    return { userId: id, requires2FA: false };
  }

  async login(userId: string, masterPassword: string): Promise<LoginResult> {
    const db = getDb();
    // 根据用户ID查找用户
    console.info(`[Auth] Login attempt for user: ${userId}`);
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const user = rows[0];

    if (!user) {
      console.warn(`[Auth] User not found: ${userId}`);
      throw new Error('AUTH_INVALID_PASSWORD');
    }

    console.info(`[Auth] Verifying password for user: ${userId}, hash length: ${user.masterPasswordHash?.length ?? 0}`);
    const isValid = await verifyPassword(user.masterPasswordHash, masterPassword);
    console.info(`[Auth] Password verification result for user: ${userId} => ${isValid}`);
    if (!isValid) {
      console.warn(`[Auth] Invalid password for user: ${userId}`);
      throw new Error('AUTH_INVALID_PASSWORD');
    }

    // 更新最后登录时间
    console.info(`[Auth] Login successful for user: ${userId}`);
    await db
      .update(users)
      .set({ lastLoginAt: new Date().toISOString() })
      .where(eq(users.id, user.id));

    return {
      userId: user.id,
      requires2FA: user.twoFactorEnabled === 1,
    };
  }
}

export const authService = new AuthService();