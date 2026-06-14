/**
 * Vault Key 服务器端加密模块
 *
 * 每个 Vault（密码库）拥有独立的随机 vault key，
 * 用于加密/解密该密码库中的所有密码项。
 * vault key 本身使用服务器端密钥（AES-256-GCM）加密后存储在数据库中。
 *
 * 安全要求：
 * - 必须在环境变量 VAULT_KEY_ENCRYPTION_KEY 中配置 64 字符 hex 密钥
 * - 应用启动时会检查该配置，缺失则拒绝启动
 */

import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';

const VAULT_KEY_ENCRYPTION_KEY = readVaultKeyEncryptionKey();

/**
 * 从环境变量读取 vault key 加密密钥，缺失或无效则抛出异常
 */
function readVaultKeyEncryptionKey(): string {
  const key = process.env.VAULT_KEY_ENCRYPTION_KEY;
  if (!key) {
    throw new Error(
      '[VaultKeyCrypto] 安全配置缺失：必须设置环境变量 VAULT_KEY_ENCRYPTION_KEY（64 字符 hex 字符串，即 32 字节密钥）。\n' +
      '生成方法：node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
    );
  }
  if (!/^[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error(
      '[VaultKeyCrypto] 安全配置无效：VAULT_KEY_ENCRYPTION_KEY 必须是 64 字符的 hex 字符串（32 字节），当前长度=' + key.length
    );
  }
  console.info('[VaultKeyCrypto] 服务器密钥已加载');
  return key;
}

/**
 * 生成随机 vault key（32 字节，base64 编码）
 */
export function generateVaultKey(): string {
  return randomBytes(32).toString('base64');
}

/**
 * 使用服务器密钥加密 vault key（AES-256-GCM）
 * @returns 格式: "iv:authTag:ciphertext"（均为 base64）
 */
export function encryptVaultKey(vaultKey: string): string {
  const key = Buffer.from(VAULT_KEY_ENCRYPTION_KEY, 'hex');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(vaultKey, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * 使用服务器密钥解密 vault key
 * @param encrypted - 格式: "iv:authTag:ciphertext"（均为 base64）
 * @returns 原始 vault key（base64 字符串）
 */
export function decryptVaultKey(encrypted: string): string {
  const key = Buffer.from(VAULT_KEY_ENCRYPTION_KEY, 'hex');
  const parts = encrypted.split(':');
  if (parts.length !== 3) {
    throw new Error('[VaultKeyCrypto] 解密失败：加密数据格式无效');
  }
  const [ivB64, authTagB64, ciphertextB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(authTagB64, 'base64');
  const ciphertext = Buffer.from(ciphertextB64, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}
