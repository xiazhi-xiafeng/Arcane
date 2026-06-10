import { useState, useCallback, useMemo } from 'react';
import {
  Box, Slider, Typography, Checkbox, FormControlLabel,
  LinearProgress, IconButton, Button, Popover, Tooltip,
} from '@mui/material';
import { Refresh, ContentCopy, AutoAwesome } from '@mui/icons-material';
import { getPasswordStrength } from '../../utils/passwordStrength';

interface PasswordGeneratorProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  onFill: (password: string) => void;
}

interface CharsetOption {
  key: string;
  label: string;
  chars: string;
  color: string;
}

const CHARSETS: CharsetOption[] = [
  { key: 'upper', label: 'A-Z', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', color: '#1976d2' },
  { key: 'lower', label: 'a-z', chars: 'abcdefghijklmnopqrstuvwxyz', color: '#388e3c' },
  { key: 'digit', label: '0-9', chars: '0123456789', color: '#f57c00' },
  { key: 'symbol', label: '!@#$', chars: '!@#$%^&*()_+-=[]{}|;:,.<>?', color: '#7b1fa2' },
];

function generatePassword(length: number, charsets: CharsetOption[]): string {
  const allChars = charsets.map((c) => c.chars).join('');
  const arr = new Uint32Array(length);
  crypto.getRandomValues(arr);
  // 确保至少每个字符集选一个（前半部分）
  const result: string[] = [];
  for (let i = 0; i < length; i++) {
    if (i < charsets.length) {
      // 从特定字符集中选一个
      const cs = charsets[i];
      result.push(cs.chars[arr[i] % cs.chars.length]);
    } else {
      result.push(allChars[arr[i] % allChars.length]);
    }
  }
  // 打乱顺序
  for (let i = result.length - 1; i > 0; i--) {
    const j = arr[i] % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result.join('');
}

export function PasswordGenerator({ open, anchorEl, onClose, onFill }: PasswordGeneratorProps) {
  const [length, setLength] = useState(16);
  const [enabled, setEnabled] = useState<Record<string, boolean>>({
    upper: true, lower: true, digit: true, symbol: true,
  });

  const activeCharsets = useMemo(
    () => CHARSETS.filter((c) => enabled[c.key]),
    [enabled],
  );

  const password = useMemo(
    () => {
      if (activeCharsets.length === 0) return '';
      return generatePassword(length, activeCharsets);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [length, enabled, open],
  );

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const handleRegenerate = useCallback(() => {
    console.log('[PasswordGen] 重新生成密码, 长度=%d, 字符集=%s',
      length, activeCharsets.map(c => c.key).join(','));
    const startTime = performance.now();
    // 强制重新计算 (通过 state 触发)
    const newLength = length;
    setLength(newLength === 0 ? 1 : 0);
    setTimeout(() => setLength(newLength), 0);
    console.log('[PasswordGen] 重新生成触发完成, 耗时=%.2fms', performance.now() - startTime);
  }, [length, activeCharsets]);

  const handleToggle = (key: string) => {
    const next = { ...enabled, [key]: !enabled[key] };
    // 至少保留一项
    if (Object.values(next).some(Boolean)) {
      setEnabled(next);
    }
  };

  const handleCopy = () => {
    console.log('[PasswordGen] 复制密码到剪贴板, 长度=%d, 强度=%d(%s)',
      password.length, strength.score, strength.label);
    navigator.clipboard.writeText(password).then(() => {
      console.log('[PasswordGen] 剪贴板写入成功');
    }).catch((err) => {
      console.error('[PasswordGen] 剪贴板写入失败:', err);
    });
  };

  const handleFill = () => {
    console.log('[PasswordGen] 填入密码到表单, 长度=%d, 强度=%d(%s)',
      password.length, strength.score, strength.label);
    onFill(password);
    console.log('[PasswordGen] onFill 回调完成, 关闭生成器');
    onClose();
  };

  return (
    <Popover
      open={open}
      anchorEl={anchorEl}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      slotProps={{ paper: { sx: { width: 340, p: 2.5, borderRadius: 3 } } }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
        <AutoAwesome color="primary" fontSize="small" />
        <Typography variant="subtitle1" fontWeight={600}>
          密码生成器
        </Typography>
      </Box>

      {/* 长度滑块 */}
      <Typography variant="caption" color="text.secondary" gutterBottom>
        长度: <strong>{length}</strong> 位
      </Typography>
      <Slider
        value={length}
        onChange={(_, v) => setLength(v as number)}
        min={6}
        max={64}
        step={1}
        size="small"
        sx={{ mb: 1.5 }}
      />

      {/* 字符集选项 */}
      <Box sx={{ display: 'flex', gap: 1, mb: 2, flexWrap: 'wrap' }}>
        {CHARSETS.map((cs) => (
          <FormControlLabel
            key={cs.key}
            control={
              <Checkbox
                size="small"
                checked={enabled[cs.key]}
                onChange={() => handleToggle(cs.key)}
                sx={{ color: cs.color, '&.Mui-checked': { color: cs.color } }}
              />
            }
            label={cs.label}
            sx={{ mr: 0.5 }}
          />
        ))}
      </Box>

      {/* 预览区 */}
      <Box
        sx={{
          backgroundColor: 'action.hover',
          borderRadius: 2,
          p: 1.5,
          mb: 1.5,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          fontFamily: 'monospace',
          fontSize: 14,
          wordBreak: 'break-all',
          minHeight: 42,
        }}
      >
        <Box sx={{ flexGrow: 1, color: 'text.primary' }}>
          {password || '请至少选择一种字符集'}
        </Box>
        <Box sx={{ display: 'flex', gap: 0.5, flexShrink: 0 }}>
          <Tooltip title="重新生成">
            <IconButton size="small" onClick={handleRegenerate}>
              <Refresh fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="复制">
            <IconButton size="small" onClick={handleCopy}>
              <ContentCopy fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* 强度指示 */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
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
            },
          }}
        />
        <Typography
          variant="caption"
          fontWeight={600}
          sx={{ color: strength.color, minWidth: 36, textAlign: 'right' }}
        >
          {strength.label}
        </Typography>
      </Box>

      {/* 操作按钮 */}
      <Box sx={{ display: 'flex', gap: 1.5 }}>
        <Button
          fullWidth
          variant="outlined"
          startIcon={<Refresh />}
          onClick={handleRegenerate}
          sx={{ borderRadius: 2, textTransform: 'none' }}
        >
          重新生成
        </Button>
        <Button
          fullWidth
          variant="contained"
          onClick={handleFill}
          disabled={!password}
          sx={{ borderRadius: 2, textTransform: 'none' }}
        >
          填入并使用
        </Button>
      </Box>
    </Popover>
  );
}