import { useState, useEffect } from 'react';
import {
  Box, Card, CardContent, Typography, Switch, FormControlLabel,
  Button, TextField, Divider, Alert, Dialog, DialogTitle,
  DialogContent, DialogActions, CircularProgress, Chip, Stack,
  Tooltip, IconButton,
} from '@mui/material';
import {
  Shield, Logout, QrCode2, Key, Warning, Person, ContentCopy,
} from '@mui/icons-material';
import { useAuthStore } from '../stores/authStore';
import { useNavigate } from 'react-router-dom';
import { twoFactorApi } from '../services/api';

export function SettingsPage() {
  const [clipboardTimeout, setClipboardTimeout] = useState(30);
  const [saved, setSaved] = useState(false);
  const { logout, userId } = useAuthStore();
  const navigate = useNavigate();

  // 2FA 状态
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorLoading, setTwoFactorLoading] = useState(true);

  // 2FA 设置流程
  const [setupDialogOpen, setSetupDialogOpen] = useState(false);
  const [setupStep, setSetupStep] = useState<'qr' | 'verify'>('qr');
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [otpauthUrl, setOtpauthUrl] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [setupError, setSetupError] = useState('');
  const [setupLoading, setSetupLoading] = useState(false);

  // 2FA 禁用流程
  const [disableDialogOpen, setDisableDialogOpen] = useState(false);
  const [disableToken, setDisableToken] = useState('');
  const [disableError, setDisableError] = useState('');
  const [disableLoading, setDisableLoading] = useState(false);

  // 备份码
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [backupDialogOpen, setBackupDialogOpen] = useState(false);
  const [regenToken, setRegenToken] = useState('');
  const [regenLoading, setRegenLoading] = useState(false);

  // 加载 2FA 状态
  useEffect(() => {
    (async () => {
      try {
        const { data } = await twoFactorApi.getStatus();
        const status = (data as { success: boolean; data: { enabled: boolean; hasBackupCodes: boolean } }).data;
        setTwoFactorEnabled(status.enabled);
      } catch {
        // 忽略
      } finally {
        setTwoFactorLoading(false);
      }
    })();
  }, []);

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

  // 2FA 开关
  const handle2faToggle = () => {
    if (twoFactorEnabled) {
      setDisableDialogOpen(true);
      setDisableToken('');
      setDisableError('');
    } else {
      handle2faSetup();
    }
  };

  // 开始 2FA 设置
  const handle2faSetup = async () => {
    setSetupLoading(true);
    setSetupError('');
    try {
      const { data } = await twoFactorApi.setup();
      const result = (data as { success: boolean; data: { secret: string; otpauthUrl: string; qrCodeUrl: string } }).data;
      setQrCodeUrl(result.qrCodeUrl);
      setOtpauthUrl(result.otpauthUrl);
      setSetupStep('qr');
      setSetupToken('');
      setSetupDialogOpen(true);
    } catch (err) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      setSetupError(axiosErr.response?.data?.error?.message || '设置失败');
    } finally {
      setSetupLoading(false);
    }
  };

  // 验证并启用 2FA
  const handle2faVerifySetup = async () => {
    if (setupToken.length !== 6) return;
    setSetupLoading(true);
    setSetupError('');
    try {
      await twoFactorApi.verifySetup(setupToken);
      setTwoFactorEnabled(true);
      setSetupDialogOpen(false);
      // 自动获取备份码
      handleGetBackupCodes();
    } catch (err) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      setSetupError(axiosErr.response?.data?.error?.message || '验证码无效');
    } finally {
      setSetupLoading(false);
    }
  };

  // 禁用 2FA
  const handle2faDisable = async () => {
    if (!disableToken) return;
    setDisableLoading(true);
    setDisableError('');
    try {
      await twoFactorApi.disable(disableToken);
      setTwoFactorEnabled(false);
      setDisableDialogOpen(false);
    } catch (err) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      setDisableError(axiosErr.response?.data?.error?.message || '验证码无效');
    } finally {
      setDisableLoading(false);
    }
  };

  // 获取备份码
  const handleGetBackupCodes = () => {
    setBackupDialogOpen(true);
    setRegenToken('');
    setBackupCodes([]);
  };

  // 重新生成备份码
  const handleRegenBackupCodes = async () => {
    if (!regenToken) return;
    setRegenLoading(true);
    try {
      const { data } = await twoFactorApi.regenerateBackupCodes(regenToken);
      const result = (data as { success: boolean; data: { backupCodes: string[] } }).data;
      setBackupCodes(result.backupCodes);
    } catch {
      // 忽略
    } finally {
      setRegenLoading(false);
    }
  };

  // 复制用户 ID
  const handleCopyUserId = () => {
    if (userId) {
      navigator.clipboard.writeText(userId);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    }
  };

  return (
    <Box sx={{ maxWidth: 600 }}>
      <Typography variant="h5" fontWeight={600} sx={{ mb: 3 }}>
        设置
      </Typography>

      {/* 用户信息 */}
      <Card sx={{ borderRadius: 4, mb: 3 }}>
        <CardContent>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
            <Person color="primary" />
            <Typography variant="h6">用户信息</Typography>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <TextField
              label="用户 ID"
              value={userId ?? ''}
              size="small"
              fullWidth
              InputProps={{ readOnly: true }}
              sx={{ fontFamily: 'monospace' }}
            />
            <Tooltip title="复制用户 ID">
              <IconButton onClick={handleCopyUserId} size="small">
                <ContentCopy fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            登录时需要此用户 ID 来标识你的保险库。多用户环境下请妥善保存。
          </Typography>
        </CardContent>
      </Card>

      {/* 安全设置 */}
      <Card sx={{ borderRadius: 4, mb: 3 }}>
        <CardContent>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
            <Shield color="primary" />
            <Typography variant="h6">安全</Typography>
          </Box>

          {/* 2FA 开关 */}
          <Box sx={{ mb: 2 }}>
            <FormControlLabel
              control={
                <Switch
                  checked={twoFactorEnabled}
                  onChange={handle2faToggle}
                  disabled={twoFactorLoading}
                />
              }
              label="启用双因素认证 (2FA)"
            />
            <Typography variant="body2" color="text.secondary" sx={{ ml: 6 }}>
              {twoFactorEnabled
                ? '已启用 — 登录时需要额外的验证码'
                : '未启用 — 建议启用以提高账户安全性'}
            </Typography>
          </Box>

          {/* 2FA 已启用时显示的管理选项 */}
          {twoFactorEnabled && (
            <Box sx={{ ml: 6, mb: 2, display: 'flex', gap: 1 }}>
              <Button
                variant="outlined"
                size="small"
                startIcon={<Key />}
                onClick={handleGetBackupCodes}
                sx={{ textTransform: 'none', borderRadius: 2 }}
              >
                备份恢复码
              </Button>
              <Button
                variant="outlined"
                size="small"
                color="error"
                startIcon={<Warning />}
                onClick={() => { setDisableDialogOpen(true); setDisableToken(''); setDisableError(''); }}
                sx={{ textTransform: 'none', borderRadius: 2 }}
              >
                禁用 2FA
              </Button>
            </Box>
          )}

          {/* 2FA 未启用时显示的启用按钮 */}
          {!twoFactorEnabled && !twoFactorLoading && (
            <Box sx={{ ml: 6, mb: 2 }}>
              <Button
                variant="contained"
                size="small"
                startIcon={<QrCode2 />}
                onClick={handle2faSetup}
                disabled={setupLoading}
                sx={{ textTransform: 'none', borderRadius: 2 }}
              >
                {setupLoading ? <CircularProgress size={20} /> : '设置 2FA'}
              </Button>
            </Box>
          )}

          <Divider sx={{ my: 2 }} />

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

      {/* 2FA 设置对话框 */}
      <Dialog open={setupDialogOpen} onClose={() => setSetupDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>设置双因素认证 (2FA)</DialogTitle>
        <DialogContent>
          {setupStep === 'qr' && (
            <Box sx={{ textAlign: 'center', py: 2 }}>
              <Typography variant="body1" sx={{ mb: 2 }}>
                1. 使用认证器应用（如 Google Authenticator、Microsoft Authenticator）扫描下方二维码
              </Typography>
              {qrCodeUrl ? (
                <Box
                  component="img"
                  src={qrCodeUrl}
                  alt="2FA QR Code"
                  sx={{ width: 200, height: 200, mx: 'auto', mb: 2, borderRadius: 2 }}
                />
              ) : (
                <CircularProgress sx={{ mb: 2 }} />
              )}
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                无法扫码？手动输入密钥：
              </Typography>
              <TextField
                value={otpauthUrl}
                size="small"
                fullWidth
                InputProps={{ readOnly: true }}
                sx={{ mb: 2 }}
              />
              <Button
                variant="outlined"
                onClick={() => setSetupStep('verify')}
                sx={{ textTransform: 'none' }}
              >
                已扫码，下一步
              </Button>
            </Box>
          )}
          {setupStep === 'verify' && (
            <Box sx={{ py: 2 }}>
              <Typography variant="body1" sx={{ mb: 2 }}>
                2. 输入认证器应用中显示的 6 位验证码
              </Typography>
              {setupError && <Alert severity="error" sx={{ mb: 2 }}>{setupError}</Alert>}
              <TextField
                label="6 位验证码"
                value={setupToken}
                onChange={(e) => setSetupToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
                size="small"
                fullWidth
                inputProps={{ maxLength: 6, style: { textAlign: 'center', fontSize: 24, letterSpacing: 8 } }}
                sx={{ mb: 2 }}
                autoFocus
              />
              <Button
                variant="contained"
                fullWidth
                onClick={handle2faVerifySetup}
                disabled={setupToken.length !== 6 || setupLoading}
                sx={{ textTransform: 'none', py: 1.2 }}
              >
                {setupLoading ? <CircularProgress size={24} /> : '验证并启用'}
              </Button>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSetupDialogOpen(false)} sx={{ textTransform: 'none' }}>取消</Button>
        </DialogActions>
      </Dialog>

      {/* 2FA 禁用对话框 */}
      <Dialog open={disableDialogOpen} onClose={() => setDisableDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>禁用双因素认证</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2 }}>
            禁用 2FA 会降低账户安全性，请输入当前验证码确认。
          </Alert>
          {disableError && <Alert severity="error" sx={{ mb: 2 }}>{disableError}</Alert>}
          <TextField
            label="6 位验证码"
            value={disableToken}
            onChange={(e) => setDisableToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
            size="small"
            fullWidth
            inputProps={{ maxLength: 6, style: { textAlign: 'center', fontSize: 24, letterSpacing: 8 } }}
            sx={{ mb: 2 }}
            autoFocus
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDisableDialogOpen(false)} sx={{ textTransform: 'none' }}>取消</Button>
          <Button
            variant="contained"
            color="error"
            onClick={handle2faDisable}
            disabled={disableToken.length !== 6 || disableLoading}
            sx={{ textTransform: 'none' }}
          >
            {disableLoading ? <CircularProgress size={24} /> : '确认禁用'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* 备份恢复码对话框 */}
      <Dialog open={backupDialogOpen} onClose={() => setBackupDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>备份恢复码</DialogTitle>
        <DialogContent>
          {backupCodes.length > 0 ? (
            <Box>
              <Alert severity="warning" sx={{ mb: 2 }}>
                请妥善保存这些恢复码！每个恢复码只能使用一次。如果丢失认证器，可用恢复码登录。
              </Alert>
              <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ gap: 1 }}>
                {backupCodes.map((code) => (
                  <Chip key={code} label={code} variant="outlined" sx={{ fontFamily: 'monospace' }} />
                ))}
              </Stack>
            </Box>
          ) : (
            <Box>
              <Typography variant="body2" sx={{ mb: 2 }}>
                输入当前验证码以查看或重新生成备份恢复码。
              </Typography>
              <TextField
                label="6 位验证码"
                value={regenToken}
                onChange={(e) => setRegenToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
                size="small"
                fullWidth
                inputProps={{ maxLength: 6, style: { textAlign: 'center', fontSize: 24, letterSpacing: 8 } }}
                sx={{ mb: 2 }}
              />
              <Button
                variant="contained"
                fullWidth
                onClick={handleRegenBackupCodes}
                disabled={regenToken.length !== 6 || regenLoading}
                sx={{ textTransform: 'none' }}
              >
                {regenLoading ? <CircularProgress size={24} /> : '获取备份码'}
              </Button>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBackupDialogOpen(false)} sx={{ textTransform: 'none' }}>关闭</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
