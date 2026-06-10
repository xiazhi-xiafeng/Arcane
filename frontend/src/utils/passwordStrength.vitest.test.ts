/**
 * 密码强度评分测试 (vitest 格式)
 * 运行: cd frontend && pnpm test
 */

import { describe, it, expect } from 'vitest';
import { getPasswordStrength } from './passwordStrength';

describe('密码强度评分', () => {
  describe('弱密码 score ∈ [10, 34]', () => {
    it('纯数字短密码: "12345678"', () => {
      const r = getPasswordStrength('12345678');
      expect(r.score).toBe(29);
      expect(r.label).toBe('弱');
    });

    it('纯字母短密码: "abcdefgh"', () => {
      const r = getPasswordStrength('abcdefgh');
      expect(r.score).toBe(29);
      expect(r.label).toBe('弱');
    });

    it('纯字母6位: "abcdef"', () => {
      const r = getPasswordStrength('abcdef');
      expect(r.score).toBeLessThan(35);
      expect(r.label).toBe('弱');
    });

    it('混合但太短: "Ab1!"', () => {
      const r = getPasswordStrength('Ab1!');
      expect(r.score).toBe(28);
      expect(r.label).toBe('弱');
    });
  });

  describe('中密码 score ∈ [35, 59]', () => {
    it('混合8位: "Abc123!@"', () => {
      const r = getPasswordStrength('Abc123!@');
      expect(r.score).toBe(55);
      expect(r.label).toBe('中');
    });

    it('字母+数字8位: "abc12345"', () => {
      const r = getPasswordStrength('abc12345');
      expect(r.score).toBeGreaterThanOrEqual(35);
      expect(r.score).toBeLessThan(60);
      expect(r.label).toBe('中');
    });

    it('纯字母12位: "abcdefghijkl"', () => {
      const r = getPasswordStrength('abcdefghijkl');
      expect(r.score).toBe(41);
      expect(r.label).toBe('中');
    });
  });

  describe('强密码 score ∈ [60, 79]', () => {
    it('混合12位: "Abc123!@#$%^"', () => {
      const r = getPasswordStrength('Abc123!@#$%^');
      expect(r.score).toBe(75);
      expect(r.label).toBe('强');
    });
  });

  describe('很强密码 score ∈ [80, 100]', () => {
    it('混合14位', () => {
      const r = getPasswordStrength('Abc123!@#$%^&*');
      expect(r.score).toBeGreaterThanOrEqual(80);
      expect(r.label).toBe('很强');
    });

    it('混合16位', () => {
      const r = getPasswordStrength('Abc123!@#$%^&*(+)');
      expect(r.score).toBe(93);
      expect(r.label).toBe('很强');
    });

    it('混合32位', () => {
      const r = getPasswordStrength('Abc123!@#$%^&*()_+-=[]{}|;:,.<>/?');
      expect(r.score).toBe(100);
      expect(r.label).toBe('很强');
    });
  });

  describe('边界值', () => {
    it('空密码返回最低分', () => {
      const r = getPasswordStrength('');
      expect(r.score).toBeLessThanOrEqual(20);
    });

    it('最短混合密码 4 位', () => {
      const r = getPasswordStrength('Aa1!');
      expect(r.score).toBeLessThan(35);
    });

    it('刚好 8 位混合', () => {
      const r = getPasswordStrength('Abc123!@');
      expect(r.score).toBe(55);
    });

    it('刚好 12 位混合', () => {
      const r = getPasswordStrength('Abc123!@#$%^');
      expect(r.score).toBe(75);
    });

    it('刚好 16 位纯字母', () => {
      const r = getPasswordStrength('abcdefghijklmnop');
      expect(r.score).toBe(53);
    });

    it('刚好 20 位混合', () => {
      const r = getPasswordStrength('Abc123!@#$%^&*()_+ab');
      expect(r.score).toBe(100);
    });

    it('超长密码不超出 100', () => {
      const r = getPasswordStrength('A1!a' + 'x'.repeat(100));
      expect(r.score).toBeLessThanOrEqual(100);
    });

    it('score 在 0-100 范围内', () => {
      const passwords = ['', 'a', 'Aa1!', 'Abc123!@', '超强密码Test123!@#', 'x'.repeat(64)];
      for (const pw of passwords) {
        const r = getPasswordStrength(pw);
        expect(r.score).toBeGreaterThanOrEqual(0);
        expect(r.score).toBeLessThanOrEqual(100);
      }
    });
  });

  describe('标签一致性', () => {
    it('score < 35 标签为 "弱"', () => {
      expect(getPasswordStrength('12345').label).toBe('弱');
    });

    it('35 <= score < 60 标签为 "中"', () => {
      expect(getPasswordStrength('abcdefghijkl').label).toBe('中');
    });

    it('60 <= score < 80 标签为 "强"', () => {
      expect(getPasswordStrength('Abc123!@#$%^').label).toBe('强');
    });

    it('score >= 80 标签为 "很强"', () => {
      expect(getPasswordStrength('Abc123!@#$%^&*(+)').label).toBe('很强');
    });
  });

  describe('生成器典型输出', () => {
    it('8位生成: 强度至少中等', () => {
      const r = getPasswordStrength('qwls+2llAB');
      expect(r.score).toBeGreaterThanOrEqual(35);
    });

    it('16位生成: 强度很强', () => {
      const r = getPasswordStrength('J7k#mP2$xL9@qR4');
      expect(r.score).toBeGreaterThanOrEqual(80);
    });
  });
});