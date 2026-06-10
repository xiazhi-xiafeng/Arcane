export interface StrengthResult {
  score: number;   // 0-100
  label: '弱' | '中' | '强' | '很强';
  color: string;   // hex color for progress bar
}

/**
 * 密码强度评分
 *
 * 长度得分 (0-50):
 *   len * 2.5，20位封顶
 *
 * 字符多样性原始得分 (0-50):
 *   包含大写 +12.5
 *   包含小写 +12.5
 *   包含数字 +12.5
 *   包含符号 +12.5
 *
 * 长度多样性惩罚系数:
 *   len < 8   → x0.35  (短密码即使混合也弱)
 *   len < 12  → x0.7
 *   len < 16  → x0.9
 *   len >= 16 → x1.0
 *
 * 总分 = 长度分 + 多样分 * 系数，上限100
 */
export function getPasswordStrength(password: string): StrengthResult {
  const len = password.length;

  // 长度得分 (0-50)
  const lengthScore = Math.min(len * 2.5, 50);

  // 字符多样性检测
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  let rawDiversity = 0;
  if (hasUpper) rawDiversity += 12.5;
  if (hasLower) rawDiversity += 12.5;
  if (hasDigit) rawDiversity += 12.5;
  if (hasSymbol) rawDiversity += 12.5;

  // 长度对多样性的惩罚系数
  let diversityMultiplier: number;
  if (len < 8) {
    diversityMultiplier = 0.35;
  } else if (len < 12) {
    diversityMultiplier = 0.7;
  } else if (len < 16) {
    diversityMultiplier = 0.9;
  } else {
    diversityMultiplier = 1.0;
  }

  const totalScore = Math.min(
    Math.round(lengthScore + rawDiversity * diversityMultiplier),
    100,
  );

  // 标签判定
  let label: StrengthResult['label'];
  let color: string;

  if (totalScore < 35) {
    label = '弱';
    color = '#d32f2f';
  } else if (totalScore < 60) {
    label = '中';
    color = '#f57c00';
  } else if (totalScore < 80) {
    label = '强';
    color = '#388e3c';
  } else {
    label = '很强';
    color = '#1976d2';
  }

  return { score: totalScore, label, color };
}