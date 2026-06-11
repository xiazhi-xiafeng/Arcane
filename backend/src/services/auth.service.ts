import { getDb, getSqlite } from '../config/database.js';
import { users } from '../models/schema.js';
import { eq, sql } from 'drizzle-orm';
import { generateId } from '../config/jwt.js';
import {
  hashPassword,
  verifyPassword,
  splitSecret,
} from '../crypto/index.js';

export interface RegisterInput {
  username: string;
  masterPassword: string;
  passwordHint?: string;
  role?: 'admin' | 'user';
}

export interface LoginResult {
  userId: string;
  username: string;
  role: string;
  requires2FA: boolean;
}

export interface UserInfo {
  id: string;
  username: string;
  role: string;
  twoFactorEnabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export class AuthService {
  async register(input: RegisterInput): Promise<LoginResult> {
    console.info('[Auth-Service] register() 开始 | username=%s', input.username);

    // Argon2id 哈希主密码（在事务外执行，避免长时间持有锁）
    const { hash, salt } = await hashPassword(input.masterPassword);

    // 生成 Shamir 分片
    const dummyKey = Buffer.from(input.masterPassword).subarray(0, 32);
    const shards = splitSecret(dummyKey, 5, 3);

    const id = generateId();
    const now = new Date().toISOString();

    // 使用 better-sqlite3 原生事务确保用户名检查和插入的原子性，避免竞态条件
    const sqlite = getSqlite();
    const registerTx = sqlite.transaction(() => {
      const db = getDb();

      // 在事务内检查用户名是否已存在
      const existing = db.select({ id: users.id }).from(users).where(eq(users.username, input.username)).limit(1).get();
      if (existing) {
        throw new Error('AUTH_USERNAME_EXISTS');
      }

      // 在事务内计数，决定角色（第一个用户为管理员）
      const countResult = db.select({ count: sql<number>`count(*)` }).from(users).get();
      const userCount = countResult?.count ?? 0;
      const role = input.role ?? (userCount === 0 ? 'admin' : 'user');

      db.insert(users).values({
        id,
        username: input.username,
        role,
        masterPasswordHash: hash,
        masterPasswordSalt: salt,
        passwordHint: input.passwordHint || null,
        twoFactorEnabled: 0,
        shamirShards: JSON.stringify(shards),
        shamirThreshold: 3,
        createdAt: now,
        updatedAt: now,
      }).run();

      return { userId: id, username: input.username, role };
    });

    const result = registerTx();

    console.info('[Auth-Service] register() 完成 | userId=%s | role=%s', result.userId, result.role);
    return { ...result, requires2FA: false };
  }

  async login(username: string, masterPassword: string): Promise<LoginResult> {
    const db = getDb();
    // 根据用户名查找用户
    console.info('[Auth] Login attempt for user: %s', username);
    const rows = await db.select().from(users).where(eq(users.username, username)).limit(1);
    const user = rows[0];

    if (!user) {
      console.warn('[Auth] User not found: %s', username);
      throw new Error('AUTH_INVALID_PASSWORD');
    }

    console.info('[Auth] Verifying password for user: %s', username);
    const isValid = await verifyPassword(user.masterPasswordHash, masterPassword);
    if (!isValid) {
      console.warn('[Auth] Invalid password for user: %s', username);
      throw new Error('AUTH_INVALID_PASSWORD');
    }

    // 更新最后登录时间
    await db
      .update(users)
      .set({ lastLoginAt: new Date().toISOString() })
      .where(eq(users.id, user.id));

    return {
      userId: user.id,
      username: user.username,
      role: user.role,
      requires2FA: user.twoFactorEnabled === 1,
    };
  }

  /** 根据用户 ID 获取用户信息 */
  async getUserById(userId: string): Promise<UserInfo | null> {
    const db = getDb();
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const user = rows[0];
    if (!user) return null;
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      twoFactorEnabled: user.twoFactorEnabled === 1,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    };
  }

  /** 列出所有用户（管理员用） */
  async listUsers(): Promise<UserInfo[]> {
    const db = getDb();
    const rows = await db.select({
      id: users.id,
      username: users.username,
      role: users.role,
      twoFactorEnabled: users.twoFactorEnabled,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
    }).from(users);

    return rows.map((row) => ({
      id: row.id,
      username: row.username,
      role: row.role,
      twoFactorEnabled: row.twoFactorEnabled === 1,
      createdAt: row.createdAt,
      lastLoginAt: row.lastLoginAt,
    }));
  }

  /** 修改用户角色（管理员用） */
  async updateUserRole(adminId: string, targetUserId: string, newRole: 'admin' | 'user'): Promise<void> {
    const db = getDb();
    // 验证操作者是管理员
    const admin = await db.select({ role: users.role }).from(users).where(eq(users.id, adminId)).limit(1);
    if (!admin[0] || admin[0].role !== 'admin') {
      throw new Error('AUTH_FORBIDDEN');
    }
    // 不能修改自己的角色
    if (adminId === targetUserId) {
      throw new Error('AUTH_CANNOT_MODIFY_SELF');
    }
    await db.update(users).set({ role: newRole, updatedAt: new Date().toISOString() }).where(eq(users.id, targetUserId));
  }

  /** 验证主密码是否正确（解锁保险库用） */
  async verifyMasterPassword(userId: string, masterPassword: string): Promise<boolean> {
    console.log('[AuthService] verifyMasterPassword: 查询用户哈希, userId=%s', userId);
    const db = getDb();
    const rows = await db.select({ masterPasswordHash: users.masterPasswordHash }).from(users).where(eq(users.id, userId)).limit(1);
    const user = rows[0];
    if (!user) {
      console.warn('[AuthService] verifyMasterPassword: 用户不存在, userId=%s', userId);
      return false;
    }
    const valid = verifyPassword(user.masterPasswordHash, masterPassword);
    console.log('[AuthService] verifyMasterPassword: 验证完成, userId=%s, valid=%s', userId, valid);
    return valid;
  }

  /** 删除用户（管理员用） */
  async deleteUser(adminId: string, targetUserId: string): Promise<void> {
    const db = getDb();
    // 验证操作者是管理员
    const admin = await db.select({ role: users.role }).from(users).where(eq(users.id, adminId)).limit(1);
    if (!admin[0] || admin[0].role !== 'admin') {
      throw new Error('AUTH_FORBIDDEN');
    }
    // 不能删除自己
    if (adminId === targetUserId) {
      throw new Error('AUTH_CANNOT_DELETE_SELF');
    }
    await db.delete(users).where(eq(users.id, targetUserId));
  }
}

export const authService = new AuthService();