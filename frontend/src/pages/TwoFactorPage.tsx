import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Card, CardContent, TextField, Button, Typography,
  Alert, CircularProgress, InputAdornment,
} from '@mui/material';
import { Shield, VpnKey } from '@mui/icons-material';
import { twoFactorApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';

export function TwoFactorPage() {
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { userId, setTokens, setRequires2FA } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (token.length !== 6) return;
    setError('');
    setLoading(true);

    try {
      // 使用 2FA 登录验证端点（不需要 JWT）
      const { data } = await twoFactorApi.verifyLogin(userId!, token);
      const result = (data as { success: boolean; data: { accessToken: string; refreshToken: string } }).data;

      setTokens(result.accessToken, result.refreshToken);
      setRequires2FA(false);
      navigate('/vault');
    } catch (err) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      setError(axiosErr.response?.data?.error?.message || '验证码无效');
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
      <Card sx={{ maxWidth: 400, width: '100%', borderRadius: 4 }}>
        <CardContent sx={{ p: 4 }}>
          <Box sx={{ textAlign: 'center', mb: 3 }}>
            <Box
              sx={{
                width: 56, height: 56, borderRadius: '50%',
                bgcolor: 'warning.main', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
                mx: 'auto', mb: 2,
              }}
            >
              <Shield sx={{ color: 'white', fontSize: 28 }} />
            </Box>
            <Typography variant="h5" fontWeight={700}>
              双因素认证
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              请输入认证器应用中的 6 位验证码
            </Typography>
          </Box>

          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

          <form onSubmit={handleSubmit}>
            <TextField
              fullWidth
              label="6 位验证码"
              value={token}
              onChange={(e) => setToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
              autoComplete="one-time-code"
              autoFocus
              inputProps={{
                maxLength: 6,
                style: { textAlign: 'center', fontSize: 28, letterSpacing: 10 },
              }}
              sx={{ mb: 2.5 }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <VpnKey />
                  </InputAdornment>
                ),
              }}
            />

            <Button
              fullWidth
              type="submit"
              variant="contained"
              size="large"
              disabled={token.length !== 6 || loading}
              sx={{ py: 1.4, borderRadius: 2, textTransform: 'none', fontSize: 16 }}
            >
              {loading ? <CircularProgress size={24} color="inherit" /> : '验证'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </Box>
  );
}
