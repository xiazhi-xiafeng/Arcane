import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  Button, Slider, Typography, Box, ToggleButtonGroup, ToggleButton,
} from '@mui/material';
import { Timer, DarkMode, LightMode, SettingsBrightness } from '@mui/icons-material';
import { useSettingsStore } from '../../stores/settingsStore';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsDialog({ open, onClose }: SettingsDialogProps) {
  const { clipboardTimeout, setClipboardTimeout, themeMode, setThemeMode } = useSettingsStore();

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      slotProps={{ paper: { sx: { borderRadius: 3 } } }}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Timer fontSize="small" color="primary" />
        设置
      </DialogTitle>

      <DialogContent sx={{ pt: 1 }}>
        {/* 主题模式 */}
        <Typography variant="subtitle2" gutterBottom>
          外观主题
        </Typography>
        <ToggleButtonGroup
          value={themeMode}
          exclusive
          onChange={(_, v) => {
            if (v) {
              console.log('[Settings] 主题切换: %s → %s', themeMode, v);
              setThemeMode(v);
            }
          }}
          size="small"
          fullWidth
          sx={{ mb: 3 }}
        >
          <ToggleButton value="light" sx={{ textTransform: 'none' }}>
            <LightMode fontSize="small" sx={{ mr: 0.5 }} /> 亮色
          </ToggleButton>
          <ToggleButton value="dark" sx={{ textTransform: 'none' }}>
            <DarkMode fontSize="small" sx={{ mr: 0.5 }} /> 暗色
          </ToggleButton>
          <ToggleButton value="system" sx={{ textTransform: 'none' }}>
            <SettingsBrightness fontSize="small" sx={{ mr: 0.5 }} /> 跟随系统
          </ToggleButton>
        </ToggleButtonGroup>

        {/* 剪贴板设置 */}
        <Typography variant="subtitle2" gutterBottom>
          剪贴板自动清除时间
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          复制密码后，系统将在 <strong>{clipboardTimeout} 秒</strong> 后自动清除剪贴板
        </Typography>

        <Box sx={{ px: 1 }}>
          <Slider
            value={clipboardTimeout}
            onChange={(_, v) => setClipboardTimeout(v as number)}
            min={5}
            max={300}
            step={5}
            marks={[
              { value: 5, label: '5s' },
              { value: 30, label: '30s' },
              { value: 60, label: '1m' },
              { value: 120, label: '2m' },
              { value: 300, label: '5m' },
            ]}
          />
        </Box>

        <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 0.5 }}>
          <Typography variant="caption" color="text.secondary">频繁清除</Typography>
          <Typography variant="caption" color="text.secondary">保留更久</Typography>
        </Box>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} variant="contained" sx={{ borderRadius: 2 }}>
          完成
        </Button>
      </DialogActions>
    </Dialog>
  );
}