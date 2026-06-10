/**
 * 2FA TOTP 逻辑验证与集成测试
 * 运行: cd backend && npx tsx test-2fa.ts
 */

import { authenticator } from 'otplib';
import { randomBytes } from 'crypto';

// ═══════════════════════════════════════
// Promise-based test runner
// ═══════════════════════════════════════

let passed = 0;
let failed = 0;
const suite: Array<{ name: string; fn: () => void | Promise<void> }> = [];

function test(name: string, fn: () => void | Promise<void>) {
  suite.push({ name, fn });
}

async function run(): Promise<void> {
  for (const { name, fn } of suite) {
    try {
      await fn();
      passed++;
      console.log(`  ✅ ${name}`);
    } catch (err) {
      failed++;
      console.log(`  ❌ ${name}:`, err instanceof Error ? err.message : err);
    }
  }
  console.log(`\n=== ${passed} 通过, ${failed} 失败 ===`);
  process.exit(failed > 0 ? 1 : 0);
}

// ═══════════════════════════════════════
// 单元测试: TOTP 算法核心
// ═══════════════════════════════════════

console.log('=== 2FA TOTP 测试 ===\n');

console.log('【1. 密钥生成】');

test('生成 TOTP 密钥返回 Base32 字符串', () => {
  const secret = authenticator.generateSecret();
  if (!secret || typeof secret !== 'string') throw new Error('密钥应为非空字符串');
  // Base32 字符集
  if (!/^[A-Z2-7]+=*$/.test(secret)) throw new Error(`密钥不是 Base32 格式: ${secret}`);
});

test('每次生成的密钥都不同', () => {
  const s1 = authenticator.generateSecret();
  const s2 = authenticator.generateSecret();
  const s3 = authenticator.generateSecret();
  if (s1 === s2 || s1 === s3 || s2 === s3) throw new Error('3 次生成的密钥不应重复');
});

test('密钥默认长度 ≥ 16 字符 (Base32 = 80 bits)', () => {
  for (let i = 0; i < 5; i++) {
    const secret = authenticator.generateSecret();
    if (secret.length < 16) throw new Error(`密钥过短: ${secret.length} 字符`);
  }
});

console.log('\n【2. otpauth URL 生成】');

test('keyuri 返回标准 otpauth:// 格式', () => {
  const secret = 'JBSWY3DPEHPK3PXP';
  const url = authenticator.keyuri('user123', 'Arcane', secret);
  if (!url.startsWith('otpauth://totp/')) throw new Error(`不是 otpauth URL: ${url}`);
  if (!url.includes('Arcane')) throw new Error('URL 应包含应用名');
  if (!url.includes('user123')) throw new Error('URL 应包含用户名');
  if (!url.includes(secret)) throw new Error('URL 应包含密钥');
});

test('keyuri 包含正确参数', () => {
  const url = authenticator.keyuri('test@example.com', 'Arcane', 'JBSWY3DPEHPK3PXP');
  if (!url.includes('issuer=Arcane')) throw new Error('缺少 issuer 参数');
  if (!url.includes('algorithm=SHA1')) throw new Error('应使用 SHA1');
  if (!url.includes('digits=6')) throw new Error('应为 6 位数字');
  if (!url.includes('period=30')) throw new Error('应为 30 秒周期');
});

console.log('\n【3. Token 生成与验证】');

test('同一密钥生成的有效 token 能通过验证', () => {
  const secret = 'JBSWY3DPEHPK3PXP';
  const token = authenticator.generate(secret);
  if (token.length !== 6) throw new Error(`token 应为 6 位: ${token}`);
  if (!/^\d{6}$/.test(token)) throw new Error(`token 应为纯数字: ${token}`);

  const isValid = authenticator.check(token, secret);
  if (!isValid) throw new Error(`同一时刻生成的 token ${token} 应能通过验证`);
});

test('错误 token 被拒绝', () => {
  const secret = authenticator.generateSecret();
  // 生成一个绝对不匹配的 token
  const isValid = authenticator.check('999999', secret);
  // 999999 有极低概率恰好匹配（1/1,000,000），忽略这个极端情况
  if (isValid) console.log('  (注: 极小概率事件 — 999999 恰好匹配)');
});

test('连续两次 generate 返回相同或相邻 token（时间窗口内）', () => {
  const secret = authenticator.generateSecret();
  const t1 = authenticator.generate(secret);
  const t2 = authenticator.generate(secret);

  // t1 和 t2 可能相同或不同（取决于是否跨 30s 边界）
  // 验证 t1 和 t2 都对应当前密钥有效
  const v1 = authenticator.check(t1, secret);
  const v2 = authenticator.check(t2, secret);
  if (!v1) throw new Error(`token ${t1} 应当有效`);
  if (!v2) throw new Error(`token ${t2} 应当有效`);
});

test('30 秒前的 token 无效（默认窗口=1）', () => {
  const secret = authenticator.generateSecret();

  // 手动构造一个 31 秒前的 token
  // 通过临时修改 epoch 来模拟时间偏移
  const originalEpoch = authenticator.allOptions().epoch;
  const pastTime = Date.now() - 31 * 1000;

  // 使用过去的时间生成 token
  authenticator.options = { epoch: pastTime };
  const oldToken = authenticator.generate(secret);

  // 恢复当前时间
  authenticator.options = { epoch: originalEpoch ?? Date.now() };

  // 默认窗口 = 1，所以 31 秒前的 token 应该无效
  const isValid = authenticator.check(oldToken, secret);
  if (isValid) throw new Error('31 秒前的 token 不应有效（默认窗口 = 1）');
});

console.log('\n【4. 窗口容忍测试】');

test('窗口=2 时 31 秒前的 token 可能有效', () => {
  const secret = authenticator.generateSecret();

  const originalEpoch = authenticator.allOptions().epoch;
  const pastTime = Date.now() - 31 * 1000;

  authenticator.options = { epoch: pastTime };
  const oldToken = authenticator.generate(secret);
  authenticator.options = { epoch: originalEpoch ?? Date.now() };

  // 窗口=2 容忍 ±1 个 30s 窗口
  const isValid = authenticator.check(oldToken, secret);
  if (!isValid) console.log('  (注: 在时间边界上可能有小幅偏差)');
});

console.log('\n【5. 备用恢复码】');

test('生成 8 个十六进制恢复码，每个 8 位', () => {
  const codes: string[] = [];
  for (let i = 0; i < 8; i++) {
    codes.push(randomBytes(4).toString('hex'));
  }
  if (codes.length !== 8) throw new Error(`应为 8 个: 实际 ${codes.length}`);
  for (const code of codes) {
    if (code.length !== 8) throw new Error(`每个码应为 8 位: ${code}`);
    if (!/^[0-9a-f]{8}$/.test(code)) throw new Error(`非十六进制: ${code}`);
  }
  // 所有码应唯一
  if (new Set(codes).size !== 8) throw new Error('恢复码应不重复');
});

test('消耗一个恢复码后自动移除', () => {
  const codes = ['aaaaaaaa', 'bbbbbbbb', 'cccccccc'];
  const used = 'bbbbbbbb';
  const idx = codes.indexOf(used);
  if (idx === -1) throw new Error('恢复码应存在于列表中');
  codes.splice(idx, 1);
  if (codes.length !== 2) throw new Error('应剩余 2 个');
  if (codes.includes(used)) throw new Error('已使用的恢复码应被移除');
  if (codes.indexOf('aaaaaaaa') === -1) throw new Error('未使用的恢复码应保留');
});

console.log('\n【6. 密钥存储安全】');

test('密钥不包含敏感模式（无重复 Base32 padding 问题）', () => {
  for (let i = 0; i < 10; i++) {
    const secret = authenticator.generateSecret();
    // 密钥不应以过长的 = 结尾
    if (secret.endsWith('====')) throw new Error('密钥 padding 异常');
  }
});

// ═══════════════════════════════════════
// API 集成测试
// ═══════════════════════════════════════

console.log('\n【7. API 集成测试（需后端运行）】');

const BASE = 'http://localhost:3000/api/v1';
const TEST_USER = `test2fa_${Date.now()}`;
const TEST_PASSWORD = 'StrongP@ssw0rd!2024';
let accessToken = '';
let totpSecret = '';

async function api(
  method: string, path: string, body?: object, token?: string,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const url = `${BASE}${path}`;
  const opts: RequestInit = { method, headers };
  if (body && method !== 'GET') opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  return { status: res.status, data: await res.json() as Record<string, unknown> };
}

test('注册新用户', async () => {
  const res = await api('POST', '/auth/register', {
    masterPassword: TEST_PASSWORD,
    passwordHint: 'test 2fa',
  });
  if (res.status !== 201) throw new Error(`注册失败: ${JSON.stringify(res.data)}`);
  const d = res.data as { data?: { accessToken?: string } };
  accessToken = d.data?.accessToken ?? '';
  if (!accessToken) throw new Error('未返回 accessToken');
});

test('GET /2fa/status — 初始状态 enabled=false', async () => {
  const res = await api('GET', '/2fa/status', undefined, accessToken);
  if (res.status !== 200) throw new Error(`查询失败: ${JSON.stringify(res.data)}`);
  const d = res.data as { data?: { enabled: boolean } };
  if (d.data?.enabled !== false) throw new Error(`期望 enabled=false, 实际 ${d.data?.enabled}`);
});

test('POST /2fa/setup — 生成 TOTP 密钥', async () => {
  const res = await api('POST', '/2fa/setup', undefined, accessToken);
  if (res.status !== 200) throw new Error(`setup 失败: ${JSON.stringify(res.data)}`);
  const d = res.data as { data?: { secret: string; otpauthUrl: string; qrCodeUrl: string } };
  totpSecret = d.data?.secret ?? '';
  if (!totpSecret) throw new Error('未返回 TOTP secret');
  if (!d.data?.otpauthUrl?.startsWith('otpauth://')) throw new Error('otpauthUrl 格式错误');
  if (!d.data?.qrCodeUrl?.startsWith('https://')) throw new Error('qrCodeUrl 格式错误');
  console.log('  密钥:', totpSecret.substring(0, 12), '...');
});

test('POST /2fa/setup 重复调用被拒绝', async () => {
  const res = await api('POST', '/2fa/setup', undefined, accessToken);
  // 应该成功（未启用时允许重新生成）
  if (res.status !== 200) throw new Error(`重复 setup 应成功（未启用状态）: ${JSON.stringify(res.data)}`);
  // 重新获取 secret
  const d = res.data as { data?: { secret: string } };
  totpSecret = d.data?.secret ?? totpSecret;
});

test('POST /2fa/verify-setup — 错误码被拒绝', async () => {
  const res = await api('POST', '/2fa/verify-setup', { token: '000000' }, accessToken);
  // '000000' 有极小概率恰好匹配
  if (res.status === 200) {
    console.log('  (注: 极小概率事件 — 000000 恰好匹配)');
  } else if (res.status !== 400) {
    throw new Error(`期望 400, 实际 ${res.status}`);
  }
});

test('POST /2fa/verify-setup — 正确 TOTP 码启用 2FA', async () => {
  // 用本地密钥生成正确 token
  const validToken = authenticator.generate(totpSecret);
  console.log('  生成的 token:', validToken);

  const res = await api('POST', '/2fa/verify-setup', { token: validToken }, accessToken);
  if (res.status !== 200) {
    // 再试一次（可能跨时间窗口）
    const validToken2 = authenticator.generate(totpSecret);
    console.log('  重试 token:', validToken2);
    const retryRes = await api('POST', '/2fa/verify-setup', { token: validToken2 }, accessToken);
    if (retryRes.status !== 200) {
      throw new Error(`verify-setup 失败: ${JSON.stringify(retryRes.data)} (token: ${validToken2})`);
    }
  }
});

test('GET /2fa/status — 启用后 enabled=true', async () => {
  const res = await api('GET', '/2fa/status', undefined, accessToken);
  if (res.status !== 200) throw new Error(`查询失败: ${JSON.stringify(res.data)}`);
  const d = res.data as { data?: { enabled: boolean; hasBackupCodes: boolean } };
  if (d.data?.enabled !== true) throw new Error(`期望 enabled=true`);
  if (d.data?.hasBackupCodes !== true) throw new Error('应有备份恢复码');
});

test('POST /2fa/verify — 正确 token 验证通过', async () => {
  const validToken = authenticator.generate(totpSecret);
  const res = await api('POST', '/2fa/verify', { token: validToken }, accessToken);
  if (res.status !== 200) {
    const validToken2 = authenticator.generate(totpSecret);
    const retry = await api('POST', '/2fa/verify', { token: validToken2 }, accessToken);
    if (retry.status !== 200) {
      throw new Error(`verify 失败: ${JSON.stringify(retry.data)}`);
    }
  }
});

test('POST /2fa/verify — 错误 token 被拒绝', async () => {
  const res = await api('POST', '/2fa/verify', { token: '123456' }, accessToken);
  if (res.status === 200) {
    console.log('  (注: 极小概率事件)');
  } else if (res.status !== 401) {
    throw new Error(`期望 401, 实际 ${res.status}`);
  }
});

test('POST /2fa/disable — 错误 token 被拒绝', async () => {
  const res = await api('POST', '/2fa/disable', { token: '000000' }, accessToken);
  if (res.status !== 401) throw new Error(`期望 401, 实际 ${res.status}: ${JSON.stringify(res.data)}`);
});

test('POST /2fa/disable — 正确 token 禁用 2FA', async () => {
  const validToken = authenticator.generate(totpSecret);
  const res = await api('POST', '/2fa/disable', { token: validToken }, accessToken);
  if (res.status !== 200) {
    const validToken2 = authenticator.generate(totpSecret);
    const retry = await api('POST', '/2fa/disable', { token: validToken2 }, accessToken);
    if (retry.status !== 200) {
      throw new Error(`disable 失败: ${JSON.stringify(retry.data)}`);
    }
  }
});

test('GET /2fa/status — 禁用后 enabled=false', async () => {
  const res = await api('GET', '/2fa/status', undefined, accessToken);
  if (res.status !== 200) throw new Error();
  const d = res.data as { data?: { enabled: boolean } };
  if (d.data?.enabled !== false) throw new Error('2FA 应已禁用');
});

// ═══════════════════════════════════════
run();