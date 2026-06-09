import { createHmac, timingSafeEqual } from 'node:crypto';

const ALGORITHM = 'sha512';

/**
 * HMAC-SHA512 签名
 * @returns base64 编码的 HMAC 签名 (64 bytes)
 */
export function hmacSign(data: Buffer, key: Buffer): string {
  const hmac = createHmac(ALGORITHM, key);
  hmac.update(data);
  return hmac.digest('base64');
}

/**
 * HMAC-SHA512 验证（恒定时间比较）
 */
export function hmacVerify(
  data: Buffer,
  key: Buffer,
  signatureB64: string,
): boolean {
  const expected = Buffer.from(signatureB64, 'base64');
  const actual = Buffer.from(hmacSign(data, key), 'base64');

  if (expected.length !== actual.length) {
    return false;
  }

  return timingSafeEqual(expected, actual);
}

/**
 * 派生 HMAC 密钥
 */
export function deriveHmacKey(masterKey: Buffer): Buffer {
  const { createHash } = require('node:crypto');
  const hash = createHash('sha256');
  hash.update(masterKey);
  hash.update(Buffer.from('arcane-hmac-key-v1'));
  return hash.digest();
}