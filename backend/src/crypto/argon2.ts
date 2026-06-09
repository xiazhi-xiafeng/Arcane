import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';

const ARGON2_OPTIONS: argon2.Options & { raw: true } = {
  type: argon2.argon2id,
  memoryCost: 19456,  // 19 MiB
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
  raw: true,
};

/**
 * Argon2id 密钥派生 - 从主密码派生 256-bit 加密密钥
 */
export async function deriveKey(
  password: string,
  salt: Buffer,
): Promise<Buffer> {
  return argon2.hash(password, { ...ARGON2_OPTIONS, salt });
}

/**
 * 生成随机盐值 (32 bytes)
 */
export function generateSalt(): Buffer {
  return randomBytes(32);
}

/**
 * Argon2id 密码哈希 - 用于主密码验证存储
 */
export async function hashPassword(password: string): Promise<{
  hash: string;
  salt: string;
}> {
  const salt = generateSalt();
  const hash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
    salt,
  });
  return { hash, salt: salt.toString('base64') };
}

/**
 * 验证主密码
 */
export async function verifyPassword(
  hash: string,
  password: string,
): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}