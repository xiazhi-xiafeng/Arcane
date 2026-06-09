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
    const db = getDb();
    const id = generateId();
    const now = new Date().toISOString();

    // Argon2id 哈希主密码
    const { hash, salt } = await hashPassword(input.masterPassword);

    // 生成 Shamir 分片
    const dummyKey = Buffer.from(input.masterPassword).subarray(0, 32);
    const shards = splitSecret(dummyKey, 5, 3);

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

    return { userId: id, requires2FA: false };
  }

  async login(masterPassword: string): Promise<LoginResult> {
    const db = getDb();
    // 查找用户（取第一个）
    const allUsers = await db.select().from(users).limit(1);
    const user = allUsers[0];

    if (!user) {
      throw new Error('AUTH_INVALID_PASSWORD');
    }

    const isValid = await verifyPassword(user.masterPasswordHash, masterPassword);
    if (!isValid) {
      throw new Error('AUTH_INVALID_PASSWORD');
    }

    // 更新最后登录时间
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