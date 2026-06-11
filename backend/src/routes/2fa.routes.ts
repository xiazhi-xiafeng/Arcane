import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import {
  setup2FA,
  verifySetup2FA,
  verify2FA,
  verify2FALogin,
  disable2FA,
  regenerateBackupCodes,
  get2FAStatus,
} from '../controllers/2fa.controller.js';

export const twoFactorRouter = Router();

// 2FA 登录验证（不需要 JWT 认证）
twoFactorRouter.post('/verify-login', verify2FALogin);

// 以下路由都需要 JWT 认证
twoFactorRouter.use(authMiddleware);

// GET  /api/v1/2fa/status — 查询 2FA 状态
twoFactorRouter.get('/status', get2FAStatus);

// POST /api/v1/2fa/setup — 生成 TOTP 密钥 + otpauth URL
twoFactorRouter.post('/setup', setup2FA);

// POST /api/v1/2fa/verify-setup — 验证 TOTP 并启用 2FA
twoFactorRouter.post('/verify-setup', verifySetup2FA);

// POST /api/v1/2fa/verify — 登录时验证 TOTP（需 JWT）
twoFactorRouter.post('/verify', verify2FA);

// POST /api/v1/2fa/disable — 禁用 2FA
twoFactorRouter.post('/disable', disable2FA);

// POST /api/v1/2fa/backup-codes/regenerate — 重新生成备用恢复码
twoFactorRouter.post('/backup-codes/regenerate', regenerateBackupCodes);