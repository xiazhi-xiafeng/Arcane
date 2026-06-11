import { useState, useEffect } from 'react';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import {
  Box, Card, CardContent, TextField, Button, Typography,
  Alert, InputAdornment, IconButton, CircularProgress, Link,
} from '@mui/material';
import { Visibility, VisibilityOff, LockOutlined, Person } from '@mui/icons-material';
import { authApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';

export function LoginPage() {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [userId, setUserId] = useState('');
  const { setTokens, setUserId: storeSetUserId, setRequires2FA, setMasterPassword, userId: storedUserId } = useAuthStore();
  const navigate = useNavigate();

  // 初始化时使用存储的 userId
  useEffect(() => {
    if (storedUserId) {
      setUserId(storedUserId);
    }
  }, [storedUserId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    console.info('[LoginPage] handleSubmit() | userId=%s | 密码长度=%d', userId, password.length);
    try {
      const { data } = await authApi.login(password, userId || undefined);
      console.info('[LoginPage] 登录响应 | requires2FA=%s | hasUserId=%s',
        !!data.data.requires2FA, !!data.data.userId);
      if (data.data.requires2FA) {
        setRequires2FA(true);
        storeSetUserId(data.data.userId);
        setMasterPassword(password); // 保留主密码用于 2FA 验证后重新登录
        navigate('/2fa');
        return;
      }
      setTokens(data.data.accessToken, data.data.refreshToken);
      storeSetUserId(data.data.userId);
      setMasterPassword(password);
      console.info('[LoginPage] 登录成功, 跳转 /vault');
      navigate('/vault');
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      const errMsg = axiosErr.response?.data?.error?.message || 'Login failed';
      console.error('[LoginPage] 登录失败 | error=%s', errMsg);
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        p: 2,
      }}
    >
      <Card sx={{ maxWidth: 420, width: '100%', borderRadius: 4 }}>
        <CardContent sx={{ p: 4 }}>
          <Box sx={{ textAlign: 'center', mb: 3 }}>
            <Box
              sx={{
                width: 56, height: 56, borderRadius: '50%',
                bgcolor: 'primary.main', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
                mx: 'auto', mb: 2,
              }}
            >
              <LockOutlined sx={{ color: 'white', fontSize: 28 }} />
            </Box>
            <Typography variant="h5" fontWeight={700}>
              Arcane
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              输入主密码解锁你的密码保险库
            </Typography>
          </Box>

          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

          <form onSubmit={handleSubmit}>
            {/* 用户 ID 输入 */}
            <TextField
              fullWidth
              label="用户 ID（可选，多用户时填写）"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              autoComplete="off"
              size="small"
              sx={{ mb: 2 }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Person fontSize="small" />
                  </InputAdornment>
                ),
              }}
              helperText="留空则使用上次登录的用户"
            />

            <TextField
              fullWidth
              label="主密码"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="off"
              autoFocus
              sx={{ mb: 2.5 }}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton onClick={() => setShowPassword(!showPassword)} edge="end">
                      {showPassword ? <VisibilityOff /> : <Visibility />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />

            <Button
              fullWidth
              type="submit"
              variant="contained"
              size="large"
              disabled={loading || password.length < 12}
              sx={{ py: 1.4, borderRadius: 2, textTransform: 'none', fontSize: 16 }}
            >
              {loading ? <CircularProgress size={24} color="inherit" /> : '解锁保险库'}
            </Button>
          </form>

          <Box sx={{ textAlign: 'center', mt: 2 }}>
            <Typography variant="body2">
              没有账户？{' '}
              <Link component={RouterLink} to="/register" underline="hover">
                创建新保险库
              </Link>
            </Typography>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}
