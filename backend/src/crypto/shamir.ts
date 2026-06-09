/**
 * Shamir 秘密共享 (N=5, M=3)
 * 将加密密钥拆分为5个分片，至少3个可恢复
 */

import { randomBytes, createHash } from 'node:crypto';

// GF(256) 有限域运算
const GF256_EXP: number[] = [];
const GF256_LOG: number[] = new Array(256).fill(0);

// 生成 GF(256) 指数表和对数表
function initGf256(): void {
  if (GF256_EXP.length > 0) return;
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF256_EXP[i] = x;
    GF256_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d; // AES 不可约多项式
    }
  }
  GF256_EXP[255] = GF256_EXP[0];
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  initGf256();
  const sum = GF256_LOG[a] + GF256_LOG[b];
  return GF256_EXP[sum >= 255 ? sum - 255 : sum];
}

function gfDiv(a: number, b: number): number {
  if (b === 0) throw new Error('Division by zero in GF(256)');
  if (a === 0) return 0;
  initGf256();
  const diff = GF256_LOG[a] - GF256_LOG[b];
  return GF256_EXP[diff < 0 ? diff + 255 : diff];
}

/**
 * 拉格朗日插值 - 在 GF(256) 上计算多项式在 x=0 处的值
 */
function lagrangeInterpolate(points: [number, number][]): number {
  let result = 0;
  for (let i = 0; i < points.length; i++) {
    const [xi, yi] = points[i];
    let term = yi;
    for (let j = 0; j < points.length; j++) {
      if (i === j) continue;
      const xj = points[j][0];
      // term *= (0 - xj) / (xi - xj)
      const num = gfMul(0 ^ xj, 1) === 0 ? 0 : (0 ^ xj); // -x in GF(256) = x (XOR with 0)
      const den = xi ^ xj;
      term = gfMul(term, gfDiv(num, den));
    }
    result ^= term;
  }
  return result;
}

/**
 * 拆分密钥为 N 个分片（Shamir 秘密共享）
 * @param secret - 要拆分的密钥 (Buffer)
 * @param n - 总分片数 (default 5)
 * @param k - 恢复所需最少分片数 (default 3)
 */
export function splitSecret(
  secret: Buffer,
  n: number = 5,
  k: number = 3,
): string[] {
  initGf256();

  if (k > n) throw new Error('Threshold k must be <= n');
  if (secret.length === 0) throw new Error('Secret cannot be empty');

  // 对每个字节独立进行 Shamir 拆分
  const shards: number[][] = Array.from({ length: n }, () => []);

  for (const byte of secret) {
    // 生成 k-1 个随机系数
    const coefficients = [byte];
    for (let i = 1; i < k; i++) {
      const rand = randomBytes(1)[0];
      coefficients.push(rand);
    }

    // 计算每个分片上 x=1..n 的多项式值
    for (let x = 1; x <= n; x++) {
      let y = 0;
      let xPow = 1;
      for (const coeff of coefficients) {
        y ^= gfMul(coeff, xPow);
        xPow = gfMul(xPow, x);
      }
      shards[x - 1].push(y);
    }
  }

  // 将分片编码为 JSON（包含索引和字节数据）
  return shards.map((data, i) => {
    return JSON.stringify({
      index: i + 1,
      data: Buffer.from(data).toString('base64'),
    });
  });
}

/**
 * 从分片中恢复密钥
 * @param shardJsonArray - 至少 k 个分片的 JSON 字符串
 */
export function combineSecret(shardJsonArray: string[]): Buffer {
  initGf256();

  const shards = shardJsonArray.map((s) => {
    const parsed = JSON.parse(s) as { index: number; data: string };
    return {
      index: parsed.index,
      data: Array.from(Buffer.from(parsed.data, 'base64')),
    };
  });

  if (shards.length < 3) {
    throw new Error('At least 3 shards required to reconstruct secret');
  }

  const byteLength = shards[0].data.length;
  const result: number[] = [];

  for (let byteIdx = 0; byteIdx < byteLength; byteIdx++) {
    const points: [number, number][] = shards.map((s) => [
      s.index,
      s.data[byteIdx],
    ]);
    result.push(lagrangeInterpolate(points));
  }

  return Buffer.from(result);
}

/**
 * 对分片进行哈希，用于验证分片完整性
 */
export function hashShards(shards: string[]): string {
  const hash = createHash('sha256');
  for (const shard of shards) {
    hash.update(shard);
  }
  return hash.digest('base64');
}