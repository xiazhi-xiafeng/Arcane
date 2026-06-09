import { useState } from 'react';
import {
  Box, Card, CardContent, Typography, Switch, FormControlLabel,
  Button, TextField, Divider, Alert,
} from '@mui/material';
import { useAuthStore } from '../stores/authStore';
import { useNavigate } from 'react-router-dom';
import { Logout, Shield, Download, Upload } from '@mui/icons-material';

export function SettingsPage() {
  const [clipboardTimeout, setClipboardTimeout] = useState(30);
  const [saved, setSaved] = useState(false);
  const { logout } = useAuthStore();
  const navigate = useNavigate();

  const handleLogout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    logout();
    navigate('/login');
  };

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <Box sx={{ maxWidth: 600 }}>
      <Typography variant="h5" fontWeight={600} sx={{ mb: 3 }}>
        设置
      </Typography>

      {/* 安全设置 */}
      <Card sx={{ borderRadius: 4, mb: 3 }}>
        <CardContent>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
            <Shield color="primary" />
            <Typography variant="h6">安全</Typography>
          </Box>

          <FormControlLabel
            control={<Switch />}
            label="启用双因素认证 (2FA)"
            sx={{ mb: 2 }}
          />

          <TextField
            label="剪贴板自动清除 (秒)"
            type="number"
            value={clipboardTimeout}
            onChange={(e) => setClipboardTimeout(Number(e.target.value))}
            size="small"
            fullWidth
            InputProps={{ inputProps: { min: 10, max: 300 } }}
          />
        </CardContent>
      </Card>

      {/* 数据管理 */}
      <Card sx={{ borderRadius: 4, mb: 3 }}>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 2 }}>数据管理</Typography>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <Button variant="outlined" startIcon={<Download />}
              sx={{ borderRadius: 2, textTransform: 'none' }}>
              导出数据
            </Button>
            <Button variant="outlined" startIcon={<Upload />}
              sx={{ borderRadius: 2, textTransform: 'none' }}>
              导入数据
            </Button>
          </Box>
        </CardContent>
      </Card>

      <Button variant="contained" onClick={handleSave}
        sx={{ mr: 2, borderRadius: 2, textTransform: 'none' }}>
        保存设置
      </Button>

      <Divider sx={{ my: 3 }} />

      <Button variant="outlined" color="error" startIcon={<Logout />}
        onClick={handleLogout}
        sx={{ borderRadius: 2, textTransform: 'none' }}>
        退出登录
      </Button>

      {saved && (
        <Alert severity="success" sx={{ mt: 2 }}>设置已保存</Alert>
      )}
    </Box>
  );
}