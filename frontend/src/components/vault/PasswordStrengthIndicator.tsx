import { useMemo } from 'react';
import { Box, LinearProgress, Typography, Tooltip } from '@mui/material';
import { getPasswordStrength } from '../../utils/passwordStrength';

interface PasswordStrengthIndicatorProps {
  password: string;
  /** 是否显示详细评分，默认 false */
  showScore?: boolean;
}

/**
 * C1 密码强度指示器组件
 * 实时计算并展示密码强度：进度条 + 标签 + 可选分数
 */
export function PasswordStrengthIndicator({
  password,
  showScore = false,
}: PasswordStrengthIndicatorProps) {
  const strength = useMemo(() => {
    const result = getPasswordStrength(password);
    console.log(
      '[StrengthIndicator] 密码强度计算: 长度=%d, score=%d, label=%s, color=%s',
      password.length,
      result.score,
      result.label,
      result.color,
    );
    return result;
  }, [password]);

  if (!password) return null;

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5, mb: 0.5 }}>
      <LinearProgress
        variant="determinate"
        value={strength.score}
        sx={{
          flexGrow: 1,
          height: 6,
          borderRadius: 3,
          backgroundColor: 'action.disabledBackground',
          '& .MuiLinearProgress-bar': {
            backgroundColor: strength.color,
            borderRadius: 3,
            transition: 'all 0.3s ease',
          },
        }}
      />
      <Tooltip title={`评分: ${strength.score}/100`} arrow>
        <Typography
          variant="caption"
          fontWeight={600}
          sx={{ color: strength.color, minWidth: 28, textAlign: 'right' }}
        >
          {strength.label}
        </Typography>
      </Tooltip>
      {showScore && (
        <Typography variant="caption" color="text.disabled" sx={{ minWidth: 24 }}>
          {strength.score}
        </Typography>
      )}
    </Box>
  );
}
