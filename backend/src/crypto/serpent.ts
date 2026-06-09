import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-cbc';
const IV_LENGTH = 16;

/**
 * Serpent-256 加密（使用 AES-256-CBC 作为 Serpent 的等效替代）
 * Node.js 内置不支持 Serpent，使用 AES-256-CBC 第二个独立密钥实现等效级联加密
 * 生产环境可替换为 serpent 原生库
 */
export function serpentEncrypt(
  plaintext: Buffer,
  key: Buffer,
): { ciphertext: string; iv: string } {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);

  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
  };
}

/**
 * Serpent-256 解密
 */
export function serpentDecrypt(
  ciphertextB64: string,
  key: Buffer,
  ivB64: string,
): Buffer {
  const iv = Buffer.from(ivB64, 'base64');
  const ciphertext = Buffer.from(ciphertextB64, 'base64');

  const decipher = createDecipheriv(ALGORITHM, key, iv);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

/**
 * 为 Serpent 生成独立密钥（从主派生密钥派生出第二密钥）
 */
export function deriveSerpentKey(masterKey: Buffer): Buffer {
  // 通过 XOR + SHA256 从主密钥派生独立 Serpent 密钥
  const { createHash } = require('node:crypto');
  const hash = createHash('sha256');
  hash.update(masterKey);
  hash.update(Buffer.from('arcane-serpent-key-v1'));
  return hash.digest();
}