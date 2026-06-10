/**
 * 加密模块单元测试 (vitest)
 * 测试 5 层加密流水线的每个环节
 *
 * 运行: cd backend && pnpm test
 */

import { describe, it, expect } from 'vitest';
import { aesEncrypt, aesDecrypt } from './aes.js';
import { deriveKey, generateSalt, hashPassword, verifyPassword } from './argon2.js';
import { serpentEncrypt, serpentDecrypt, deriveSerpentKey } from './serpent.js';
import { hmacSign, hmacVerify, deriveHmacKey } from './hmac.js';
import { splitSecret, combineSecret } from './shamir.js';
import { encryptPipeline, decryptPipeline } from './pipeline.js';
import { randomBytes } from 'crypto';

const TEST_KEY = randomBytes(32);
const TEST_PLAINTEXT = 'Hello Arcane! 你好密码管理器 🔐';
const TEST_PASSWORD = 'CorrectHorseBatteryStaple!23';

// ─── 1. AES-256-GCM ───
describe('1. AES-256-GCM 加密/解密', () => {
  it('加密后能正确解密还原明文', () => {
    const plaintext = Buffer.from(TEST_PLAINTEXT, 'utf-8');
    const { ciphertext, iv, authTag } = aesEncrypt(plaintext, TEST_KEY);

    const decrypted = aesDecrypt(ciphertext, TEST_KEY, iv, authTag);
    expect(decrypted.toString('utf-8')).toBe(TEST_PLAINTEXT);
  });

  it('每次加密产生不同的 IV 和密文', () => {
    const plaintext = Buffer.from('same text', 'utf-8');
    const r1 = aesEncrypt(plaintext, TEST_KEY);
    const r2 = aesEncrypt(plaintext, TEST_KEY);

    expect(r1.iv).not.toBe(r2.iv);
    expect(r1.ciphertext).not.toBe(r2.ciphertext);
  });

  it('IV 长度为 12 bytes 的 base64', () => {
    const buf = Buffer.from('test', 'utf-8');
    const { iv } = aesEncrypt(buf, TEST_KEY);
    expect(Buffer.from(iv, 'base64').length).toBe(12);
  });

  it('错误的 authTag 导致解密失败', () => {
    const plaintext = Buffer.from('secret', 'utf-8');
    const { ciphertext, iv } = aesEncrypt(plaintext, TEST_KEY);

    // 使用另一个加密结果的 authTag
    const other = aesEncrypt(Buffer.from('other', 'utf-8'), TEST_KEY);

    expect(() => aesDecrypt(ciphertext, TEST_KEY, iv, other.authTag)).toThrow();
  });

  it('错误的密钥导致解密失败', () => {
    const plaintext = Buffer.from('secret', 'utf-8');
    const { ciphertext, iv, authTag } = aesEncrypt(plaintext, TEST_KEY);

    const wrongKey = randomBytes(32);
    expect(() => aesDecrypt(ciphertext, wrongKey, iv, authTag)).toThrow();
  });

  it('密钥必须是 32 bytes (256 bits)', () => {
    const plaintext = Buffer.from('test', 'utf-8');
    // 31-byte 密钥应被拒绝
    expect(() => aesEncrypt(plaintext, randomBytes(31))).toThrow();
  });
});

// ─── 2. Argon2id ───
describe('2. Argon2id 密钥派生', () => {
  it('salt 长度为 32 bytes', () => {
    const salt = generateSalt();
    expect(salt.length).toBe(32);
  });

  it('deriveKey 输出 32 bytes 密钥', async () => {
    const salt = generateSalt();
    const key = await deriveKey(TEST_PASSWORD, salt);
    expect(key.length).toBe(32);
  });

  it('相同密码+盐值派生出相同密钥', async () => {
    const salt = generateSalt();
    const k1 = await deriveKey(TEST_PASSWORD, salt);
    const k2 = await deriveKey(TEST_PASSWORD, salt);
    expect(k1.equals(k2)).toBe(true);
  });

  it('不同盐值派生出不同密钥', async () => {
    const s1 = generateSalt();
    const s2 = generateSalt();
    const k1 = await deriveKey(TEST_PASSWORD, s1);
    const k2 = await deriveKey(TEST_PASSWORD, s2);
    expect(k1.equals(k2)).toBe(false);
  });

  it('不同密码+相同盐值派生出不同密钥', async () => {
    const salt = generateSalt();
    const k1 = await deriveKey('password1', salt);
    const k2 = await deriveKey('password2', salt);
    expect(k1.equals(k2)).toBe(false);
  });

  it('hashPassword 返回 hash + salt', async () => {
    const { hash, salt } = await hashPassword(TEST_PASSWORD);
    expect(hash).toBeTruthy();
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(salt).toBeTruthy();
    expect(Buffer.from(salt, 'base64').length).toBe(32);
  });

  it('verifyPassword 正确验证密码', async () => {
    const { hash } = await hashPassword(TEST_PASSWORD);
    const ok = await verifyPassword(hash, TEST_PASSWORD);
    expect(ok).toBe(true);
  });

  it('verifyPassword 拒绝错误密码', async () => {
    const { hash } = await hashPassword(TEST_PASSWORD);
    const ok = await verifyPassword(hash, 'wrong_password');
    expect(ok).toBe(false);
  });

  it('每次 hashPassword 产生不同结果', async () => {
    const r1 = await hashPassword(TEST_PASSWORD);
    const r2 = await hashPassword(TEST_PASSWORD);
    expect(r1.hash).not.toBe(r2.hash);
    expect(r1.salt).not.toBe(r2.salt);
  });
});

// ─── 3. Serpent-256 ───
describe('3. Serpent-256 (AES-256-CBC 等效) 加密/解密', () => {
  it('加密后解密能还原原文', () => {
    const plaintext = Buffer.from(TEST_PLAINTEXT, 'utf-8');
    const key = deriveSerpentKey(TEST_KEY);
    const { ciphertext, iv } = serpentEncrypt(plaintext, key);

    const decrypted = serpentDecrypt(ciphertext, key, iv);
    expect(decrypted.toString('utf-8')).toBe(TEST_PLAINTEXT);
  });

  it('每次加密产生不同 IV', () => {
    const buf = Buffer.from('same', 'utf-8');
    const key = deriveSerpentKey(TEST_KEY);
    const r1 = serpentEncrypt(buf, key);
    const r2 = serpentEncrypt(buf, key);
    expect(r1.iv).not.toBe(r2.iv);
  });

  it('错误 IV 导致解密失败', () => {
    const plaintext = Buffer.from('secret', 'utf-8');
    const key = deriveSerpentKey(TEST_KEY);
    const { ciphertext } = serpentEncrypt(plaintext, key);

    const wrongIv = serpentEncrypt(Buffer.from('x', 'utf-8'), key).iv;
    expect(() => serpentDecrypt(ciphertext, key, wrongIv)).toThrow();
  });

  it('deriveSerpentKey 输出 32 bytes', () => {
    const sk = deriveSerpentKey(TEST_KEY);
    expect(sk.length).toBe(32);
  });

  it('从不同主密钥派生不同的 Serpent 密钥', () => {
    const k1 = deriveSerpentKey(TEST_KEY);
    const k2 = deriveSerpentKey(randomBytes(32));
    expect(k1.equals(k2)).toBe(false);
  });
});

// ─── 4. HMAC-SHA512 ───
describe('4. HMAC-SHA512 签名/验证', () => {
  it('签名和验证通过', () => {
    const key = deriveHmacKey(TEST_KEY);
    const data = Buffer.from(TEST_PLAINTEXT, 'utf-8');
    const sig = hmacSign(data, key);
    expect(hmacVerify(data, key, sig)).toBe(true);
  });

  it('篡改数据后验证失败', () => {
    const key = deriveHmacKey(TEST_KEY);
    const data = Buffer.from(TEST_PLAINTEXT, 'utf-8');
    const sig = hmacSign(data, key);

    const tampered = Buffer.from('tampered data', 'utf-8');
    expect(hmacVerify(tampered, key, sig)).toBe(false);
  });

  it('错误密钥验证失败', () => {
    const key = deriveHmacKey(TEST_KEY);
    const wrongKey = deriveHmacKey(randomBytes(32));
    const data = Buffer.from(TEST_PLAINTEXT, 'utf-8');
    const sig = hmacSign(data, key);

    expect(hmacVerify(data, wrongKey, sig)).toBe(false);
  });

  it('签名长度为 64 bytes base64', () => {
    const key = deriveHmacKey(TEST_KEY);
    const sig = hmacSign(Buffer.from('test', 'utf-8'), key);
    expect(Buffer.from(sig, 'base64').length).toBe(64);
  });

  it('deriveHmacKey 输出 32 bytes', () => {
    const hk = deriveHmacKey(TEST_KEY);
    expect(hk.length).toBe(32);
  });
});

// ─── 5. Shamir Secret Sharing ───
describe('5. Shamir 秘密共享', () => {
  it('分割5份、3份阈值后可恢复', () => {
    const secret = randomBytes(32);
    const shards = splitSecret(secret, 5, 3);
    expect(shards).toHaveLength(5);
    expect(typeof shards[0]).toBe('string');

    const recovered = combineSecret(shards.slice(0, 3));
    expect(recovered.equals(secret)).toBe(true);
  });

  it('任意3份分片均可恢复', () => {
    const secret = randomBytes(32);
    const shards = splitSecret(secret, 5, 3);

    // 测试不同组合
    const idxSets = [[0, 1, 2], [2, 3, 4], [0, 2, 4]];
    for (const idx of idxSets) {
      const recovered = combineSecret(idx.map(i => shards[i]));
      expect(recovered.equals(secret)).toBe(true);
    }
  });

  it('少于3份分片无法恢复', () => {
    const secret = randomBytes(32);
    const shards = splitSecret(secret, 5, 3);

    expect(() => combineSecret(shards.slice(0, 2))).toThrow();
  });

  it('不同秘密的分片无法交叉恢复', () => {
    const s1 = randomBytes(32);
    const s2 = randomBytes(32);
    const shards1 = splitSecret(s1, 5, 3);
    const shards2 = splitSecret(s2, 5, 3);

    // 交叉使用分片
    const mixed = [shards1[0], shards1[1], shards2[0]];
    expect(() => combineSecret(mixed)).toThrow();
  });
});

// ─── 6. 完整流水线 ───
describe('6. 5层加密流水线 完整往返', () => {
  it('加密 → 解密 完整往返', async () => {
    const packet = await encryptPipeline(TEST_PLAINTEXT, TEST_PASSWORD);

    // 验证 packet 结构完整
    expect(packet.ciphertext).toBeTruthy();
    expect(packet.salt).toBeTruthy();
    expect(packet.aesIv).toBeTruthy();
    expect(packet.aesAuthTag).toBeTruthy();
    expect(packet.serpentIv).toBeTruthy();
    expect(packet.hmacSignature).toBeTruthy();
    expect(packet.shamirShards).toHaveLength(5);

    // 用前 3 个分片解密
    const decrypted = await decryptPipeline(
      packet,
      TEST_PASSWORD,
      packet.shamirShards.slice(0, 3),
    );
    expect(decrypted).toBe(TEST_PLAINTEXT);
  });

  it('错误密码解密失败（HMAC 校验）', async () => {
    const packet = await encryptPipeline(TEST_PLAINTEXT, TEST_PASSWORD);

    await expect(
      decryptPipeline(packet, 'WrongPassword!', packet.shamirShards.slice(0, 3))
    ).rejects.toThrow();
  });

  it('篡改密文导致 HMAC 校验失败', async () => {
    const packet = await encryptPipeline(TEST_PLAINTEXT, TEST_PASSWORD);

    // 篡改密文
    const tampered = { ...packet, ciphertext: packet.ciphertext.slice(0, -2) + 'AA' };

    await expect(
      decryptPipeline(tampered, TEST_PASSWORD, packet.shamirShards.slice(0, 3))
    ).rejects.toThrow('HMAC');
  });

  it('错误分片导致 Shamir 恢复失败', async () => {
    const packet = await encryptPipeline(TEST_PLAINTEXT, TEST_PASSWORD);

    // 生成另一组分片
    const otherPacket = await encryptPipeline('other data', TEST_PASSWORD);
    const mixedShards = [
      packet.shamirShards[0],
      otherPacket.shamirShards[1],
      packet.shamirShards[2],
    ];

    await expect(
      decryptPipeline(packet, TEST_PASSWORD, mixedShards)
    ).rejects.toThrow();
  });

  it('中文和特殊字符正常往返', async () => {
    const specialText = '密码🔐!@#$%^&*()_+-=[]{}|;:\'",.<>?/`~\\';
    const packet = await encryptPipeline(specialText, TEST_PASSWORD);
    const decrypted = await decryptPipeline(
      packet, TEST_PASSWORD, packet.shamirShards.slice(0, 3),
    );
    expect(decrypted).toBe(specialText);
  });

  it('空字符串加密解密封', async () => {
    const packet = await encryptPipeline('', TEST_PASSWORD);
    const decrypted = await decryptPipeline(
      packet, TEST_PASSWORD, packet.shamirShards.slice(0, 3),
    );
    expect(decrypted).toBe('');
  });

  it('长文本（10KB）加密解密', async () => {
    const longText = 'A'.repeat(10000);
    const packet = await encryptPipeline(longText, TEST_PASSWORD);
    const decrypted = await decryptPipeline(
      packet, TEST_PASSWORD, packet.shamirShards.slice(0, 3),
    );
    expect(decrypted).toBe(longText);
  });

  it('两次加密同一明文产生不同密文', async () => {
    const p1 = await encryptPipeline('same', TEST_PASSWORD);
    const p2 = await encryptPipeline('same', TEST_PASSWORD);

    expect(p1.ciphertext).not.toBe(p2.ciphertext);
    expect(p1.salt).not.toBe(p2.salt);
    expect(p1.aesIv).not.toBe(p2.aesIv);
  });
});