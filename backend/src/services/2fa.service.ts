import { getDb } from '../config/database.js';
import { users } from '../models/schema.js';
import { eq } from 'drizzle-orm';
import { authenticator } from 'otplib';
import { randomBytes } from 'crypto';

const APP_NAME = 'Arcane';

export interface TwoFactorSetupResult {
  secret: string;
  otpauthUrl: string;
  qrCodeUrl: string;
}

export interface VerifyResult {
  success: boolean;
  code: 'OK' | 'INVALID_CODE' | 'ALREADY_ENABLED' | 'NOT_SETUP' | 'BACKUP_CODE_USED';
  verifiedWithBackup?: boolean;
}

export class TwoFactorService {
  /**
   * 生成 TOTP 密钥和 otpauth URL（2FA 尚未启用时调用）
   */
  async setup(userId: string): Promise<TwoFactorSetupResult> {
    const db = getDb();

    const row = db.select().from(users).where(eq(users.id, userId)).get();
    if (!row) throw new Error('用户不存在');

    if (row.twoFactorEnabled === 1) {
      throw new Error('2FA_ALREADY_ENABLED');
    }

    // 生成 TOTP 密钥
    const secret = authenticator.generateSecret();
    console.log('[2FA] 为用户 %s 生成 TOTP 密钥', userId);

    // 暂存密钥（验证通过后才正式启用）
    await db
      .update(users)
      .set({
        twoFactorSecret: secret,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, userId));

    // 生成 otpauth URL
    const otpauthUrl = authenticator.keyuri(userId, APP_NAME, secret);

    // 生成 QR 码 URL（Google Charts API）
    const qrCodeUrl = `https://chart.googleapis.com/chart?chs=200x200&chld=M|0&cht=qr&chl=${encodeURIComponent(otpauthUrl)}`;

    console.log('[2FA] TOTP 密钥已暂存, 等待用户验证确认');
    return { secret, otpauthUrl, qrCodeUrl };
  }

  /**
   * 验证 TOTP 令牌并启用 2FA
   */
  async verifyAndEnable(userId: string, token: string): Promise<VerifyResult> {
    const db = getDb();

    const row = db.select().from(users).where(eq(users.id, userId)).get();
    if (!row) throw new Error('用户不存在');

    if (row.twoFactorEnabled === 1) {
      console.log('[2FA] 用户 %s 2FA 已启用, 拒绝重复开启', userId);
      return { success: false, code: 'ALREADY_ENABLED' };
    }

    if (!row.twoFactorSecret) {
      console.log('[2FA] 用户 %s 未生成 TOTP 密钥', userId);
      return { success: false, code: 'NOT_SETUP' };
    }

    console.log('[2FA] 验证 setup token, 用户=%s', userId);
    const isValid = authenticator.check(token, row.twoFactorSecret);

    if (!isValid) {
      console.warn('[2FA] Setup token 验证失败, 用户=%s', userId);
      return { success: false, code: 'INVALID_CODE' };
    }

    // 生成备份恢复码
    const backupCodes = this.generateBackupCodes();

    await db
      .update(users)
      .set({
        twoFactorEnabled: 1,
        twoFactorBackupCodes: JSON.stringify(backupCodes),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, userId));

    console.log('[2FA] 用户 %s 2FA 启用成功, 生成 %d 个备用恢复码', userId, backupCodes.length);
    return { success: true, code: 'OK' };
  }

  /**
   * 登录时验证 TOTP 令牌（支持备用恢复码）
   */
  async verify(userId: string, token: string): Promise<VerifyResult> {
    const db = getDb();

    const row = db.select().from(users).where(eq(users.id, userId)).get();
    if (!row) throw new Error('用户不存在');

    if (row.twoFactorEnabled !== 1) {
      console.log('[2FA] 用户 %s 未启用 2FA, 跳过验证', userId);
      return { success: true, code: 'OK' };
    }

    if (!row.twoFactorSecret) {
      console.error('[2FA] 用户 %s 2FA 已启用但缺少密钥!', userId);
      return { success: false, code: 'NOT_SETUP' };
    }

    // 先尝试 TOTP
    console.log('[2FA] 登录验证 token, 用户=%s', userId);
    const isTotpValid = authenticator.check(token, row.twoFactorSecret);

    if (isTotpValid) {
      console.log('[2FA] TOTP token 验证通过, 用户=%s', userId);
      return { success: true, code: 'OK' };
    }

    // 再尝试备用恢复码
    if (row.twoFactorBackupCodes) {
      let backupCodes: string[];
      try {
        backupCodes = JSON.parse(row.twoFactorBackupCodes);
      } catch {
        backupCodes = [];
      }

      const codeIndex = backupCodes.indexOf(token);
      if (codeIndex !== -1) {
        // 消耗该恢复码
        backupCodes.splice(codeIndex, 1);
        await db
          .update(users)
          .set({
            twoFactorBackupCodes: JSON.stringify(backupCodes),
            updatedAt: new Date().toISOString(),
          })
          .where(eq(users.id, userId));

        console.log('[2FA] 用户 %s 使用备用恢复码验证通过 (剩余 %d)', userId, backupCodes.length);
        return { success: true, code: 'OK', verifiedWithBackup: true };
      }
    }

    console.warn('[2FA] Token 验证失败, 用户=%s', userId);
    return { success: false, code: 'INVALID_CODE' };
  }

  /**
   * 禁用 2FA（需提供当前有效 TOTP token）
   */
  async disable(userId: string, token: string): Promise<VerifyResult> {
    const db = getDb();

    const row = db.select().from(users).where(eq(users.id, userId)).get();
    if (!row) throw new Error('用户不存在');

    if (row.twoFactorEnabled !== 1) {
      return { success: false, code: 'NOT_SETUP' };
    }

    console.log('[2FA] 验证禁用请求, 用户=%s', userId);
    const isValid = row.twoFactorSecret
      ? authenticator.check(token, row.twoFactorSecret)
      : false;

    if (!isValid) {
      console.warn('[2FA] 禁用请求 token 无效, 用户=%s', userId);
      return { success: false, code: 'INVALID_CODE' };
    }

    await db
      .update(users)
      .set({
        twoFactorEnabled: 0,
        twoFactorSecret: null,
        twoFactorBackupCodes: null,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, userId));

    console.log('[2FA] 用户 %s 2FA 已禁用', userId);
    return { success: true, code: 'OK' };
  }

  /**
   * 重新生成备份恢复码
   */
  async regenerateBackupCodes(userId: string, token: string): Promise<string[] | null> {
    const db = getDb();

    const row = db.select().from(users).where(eq(users.id, userId)).get();
    if (!row || row.twoFactorEnabled !== 1) return null;

    console.log('[2FA] 验证身份以重新生成备份码, 用户=%s', userId);
    const isValid = row.twoFactorSecret
      ? authenticator.check(token, row.twoFactorSecret)
      : false;

    if (!isValid) {
      console.warn('[2FA] 重新生成备份码 token 验证失败, 用户=%s', userId);
      return null;
    }

    const newCodes = this.generateBackupCodes();
    await db
      .update(users)
      .set({
        twoFactorBackupCodes: JSON.stringify(newCodes),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(users.id, userId));

    console.log('[2FA] 用户 %s 备份恢复码已重新生成', userId);
    return newCodes;
  }

  /**
   * 获取 2FA 状态
   */
  async getStatus(userId: string): Promise<{ enabled: boolean; hasBackupCodes: boolean }> {
    const db = getDb();
    const row = db.select().from(users).where(eq(users.id, userId)).get();
    if (!row) throw new Error('用户不存在');

    const backupCodes = row.twoFactorBackupCodes
      ? (JSON.parse(row.twoFactorBackupCodes) as string[])
      : [];

    return {
      enabled: row.twoFactorEnabled === 1,
      hasBackupCodes: backupCodes.length > 0,
    };
  }

  /**
   * 生成 8 个一次性备份恢复码
   */
  private generateBackupCodes(): string[] {
    const codes: string[] = [];
    for (let i = 0; i < 8; i++) {
      const bytes = randomBytes(4);
      // 8 位十六进制 = 4 字节
      codes.push(bytes.toString('hex'));
    }
    console.log('[2FA] 生成 %d 个备份恢复码', codes.length);
    return codes;
  }
}

export const twoFactorService = new TwoFactorService();