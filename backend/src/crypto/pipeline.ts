/**
 * 5层加密流水线编排
 *
 * 加密流程: Plaintext → Argon2id(KDF) → AES-256-GCM → Serpent-256 → HMAC-SHA512 → ShamirSS
 * 解密流程: ShamirSS → HMAC-SHA512(Verify) → Serpent-256 → AES-256-GCM → Plaintext
 */

import { deriveKey, generateSalt } from './argon2.js';
import { aesEncrypt, aesDecrypt } from './aes.js';
import { serpentEncrypt, serpentDecrypt, deriveSerpentKey } from './serpent.js';
import { hmacSign, hmacVerify, deriveHmacKey } from './hmac.js';
import { splitSecret, combineSecret } from './shamir.js';

/** 加密后的完整数据包 */
export interface EncryptedPacket {
  ciphertext: string;       // 最终密文 (base64)
  salt: string;             // Argon2id 盐值 (base64)
  aesIv: string;            // AES-256-GCM IV (base64)
  aesAuthTag: string;       // AES-256-GCM 认证标签 (base64)
  serpentIv: string;        // Serpent-256 IV (base64)
  hmacSignature: string;    // HMAC-SHA512 签名 (base64)
  shamirShards: string[];   // Shamir 密钥分片 (JSON 字符串数组)
}

/**
 * 5层加密流水线
 * @param plaintext - 明文密码
 * @param masterPassword - 用户主密码
 */
export async function encryptPipeline(
  plaintext: string,
  masterPassword: string,
): Promise<EncryptedPacket> {
  const plaintextBuffer = Buffer.from(plaintext, 'utf-8');

  // [1] Argon2id 密钥派生
  const salt = generateSalt();
  const masterKey = await deriveKey(masterPassword, salt);

  // [2] AES-256-GCM 加密
  const aesResult = aesEncrypt(plaintextBuffer, masterKey);

  // [3] Serpent-256 级联加密
  const serpentKey = deriveSerpentKey(masterKey);
  const serpentResult = serpentEncrypt(
    Buffer.from(aesResult.ciphertext, 'base64'),
    serpentKey,
  );

  // [4] HMAC-SHA512 签名
  const hmacKey = deriveHmacKey(masterKey);
  const hmacSig = hmacSign(Buffer.from(serpentResult.ciphertext, 'base64'), hmacKey);

  // [5] Shamir 秘密共享（拆分主密钥）
  const shamirShards = splitSecret(masterKey, 5, 3);

  return {
    ciphertext: serpentResult.ciphertext,
    salt: salt.toString('base64'),
    aesIv: aesResult.iv,
    aesAuthTag: aesResult.authTag,
    serpentIv: serpentResult.iv,
    hmacSignature: hmacSig,
    shamirShards,
  };
}

/**
 * 5层解密流水线
 * @param packet - 加密数据包
 * @param masterPassword - 用户主密码
 * @param shardsForRecovery - 用于恢复的 Shamir 分片 (至少3个)
 */
export async function decryptPipeline(
  packet: EncryptedPacket,
  masterPassword: string,
  shardsForRecovery: string[],
): Promise<string> {
  const salt = Buffer.from(packet.salt, 'base64');

  // [1] Argon2id 密钥派生（从分片恢复 + 密码重新派生）
  const masterKey = await deriveKey(masterPassword, salt);

  // [5 reverse] Shamir 恢复（验证密钥一致性）
  const recoveredKey = combineSecret(shardsForRecovery);
  if (!recoveredKey.equals(masterKey)) {
    console.error('[Pipeline] Shamir recovery mismatch: recovered key does not match master key');
    throw new Error('Shamir recovery mismatch - master key does not match recovered key');
  }
  console.debug('[Pipeline] Shamir recovery successful - key consistency verified');

  // [4 reverse] HMAC-SHA512 验证
  const hmacKey = deriveHmacKey(masterKey);
  const isValid = hmacVerify(
    Buffer.from(packet.ciphertext, 'base64'),
    hmacKey,
    packet.hmacSignature,
  );
  if (!isValid) {
    console.error('[Pipeline] HMAC verification failed - data may have been tampered');
    throw new Error('HMAC verification failed - data may have been tampered');
  }
  console.debug('[Pipeline] HMAC verification passed');

  // [3 reverse] Serpent-256 解密
  const serpentKey = deriveSerpentKey(masterKey);
  const afterSerpent = serpentDecrypt(
    packet.ciphertext,
    serpentKey,
    packet.serpentIv,
  );

  // [2 reverse] AES-256-GCM 解密
  const afterAes = aesDecrypt(
    afterSerpent.toString('base64'),
    masterKey,
    packet.aesIv,
    packet.aesAuthTag,
  );

  return afterAes.toString('utf-8');
}