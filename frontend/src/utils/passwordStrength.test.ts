/**
 * 密码强度评分算法单元测试
 * 运行: cd frontend && npx tsx src/utils/passwordStrength.test.ts
 */

import { getPasswordStrength } from './passwordStrength.js';

let passed = 0;
let failed = 0;

function test(name: string, password: string, expected: {
  minScore: number;
  maxScore: number;
  label: string;
}) {
  const result = getPasswordStrength(password);
  const ok = result.score >= expected.minScore
    && result.score <= expected.maxScore
    && result.label === expected.label;

  if (ok) {
    passed++;
    console.log(`  ✅ ${name}: score=${result.score} label="${result.label}"`);
  } else {
    failed++;
    console.log(`  ❌ ${name}: got score=${result.score} label="${result.label}", expected score∈[${expected.minScore},${expected.maxScore}] label="${expected.label}"`);
  }
}

console.log('=== 密码强度评分测试 ===\n');

// ─── 弱密码 ───
console.log('【弱密码】score∈[10,34]');
test('纯数字短密码', '12345678', { minScore: 10, maxScore: 34, label: '弱' });
test('纯字母短密码', 'abcdefgh', { minScore: 10, maxScore: 34, label: '弱' });
test('纯字母6位', 'abcABC', { minScore: 10, maxScore: 34, label: '弱' });
test('混合但太短', 'Ab1!', { minScore: 10, maxScore: 34, label: '弱' });

// ─── 中密码 ───
console.log('\n【中密码】score∈[35,59]');
test('混合8位', 'Abc123!@', { minScore: 35, maxScore: 59, label: '中' });
test('字母+数字8位', 'Abcd1234', { minScore: 35, maxScore: 59, label: '中' });
test('纯字母12位', 'abcdefghijkl', { minScore: 35, maxScore: 59, label: '中' });

// ─── 强密码 ───
console.log('\n【强密码】score∈[60,79]');
test('混合12位', 'Abc123!@#$%^', { minScore: 60, maxScore: 79, label: '强' });

// ─── 很强密码 ───
console.log('\n【很强密码】score∈[80,100]');
test('混合14位', 'MyP@ssw0rd!2024', { minScore: 80, maxScore: 100, label: '很强' });
test('混合16位', 'Tr0ub4dor&3Grap3s', { minScore: 80, maxScore: 100, label: '很强' });
test('混合20位', 'J7k#mP2$xL9@qR4!vN8&', { minScore: 80, maxScore: 100, label: '很强' });
test('混合24位', 'MySup3r$tr0ngP@ssw0rd!2024', { minScore: 80, maxScore: 100, label: '很强' });
test('混合32位', 'cX7#kW2!mN9@pQ4&vL8$zR6^jT3*sY5~', { minScore: 80, maxScore: 100, label: '很强' });

// ─── 边界测试 ───
console.log('\n【边界值测试】');
test('正好8位混合', 'Abc123!@', { minScore: 35, maxScore: 59, label: '中' });
test('正好12位混合', 'Abc123!@#$%^', { minScore: 60, maxScore: 79, label: '强' });
test('正好16位纯字母', 'abcdefghijklmnop', { minScore: 40, maxScore: 59, label: '中' });
test('正好20位混合', 'Abc123!@#$%^&*()_+Ab', { minScore: 80, maxScore: 100, label: '很强' });

// ─── 生成器输出验证 ───
console.log('\n【生成器典型输出验证】');

// 模拟生成器：16位 全字符集
function generatePassword(length: number, charsets: string[]): string {
  const chars = charsets.join('');
  const arr = new Uint32Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

const allCharsets = [
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  'abcdefghijklmnopqrstuvwxyz',
  '0123456789',
  '!@#$%^&*()_+-=[]{}|;:,.<>?',
];

for (const length of [8, 12, 16, 20, 32]) {
  const pwd = generatePassword(length, allCharsets);
  const result = getPasswordStrength(pwd);
  // 全字符集 + 合理长度应该至少是"中"
  const ok = result.score >= 35;
  console.log(`  ${ok ? '✅' : '❌'} 生成${length}位: score=${result.score} label="${result.label}" -> ${pwd.substring(0, 20)}...`);
  if (result.score < 35) failed++;
  else passed++;
}

// ─── 结果 ───
console.log(`\n=== ${passed} 通过, ${failed} 失败 ===`);
process.exit(failed > 0 ? 1 : 0);