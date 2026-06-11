import type { Request, Response } from 'express';
import { twoFactorService } from '../services/2fa.service.js';
import { authService } from '../services/auth.service.js';
import { generateTokenPair } from '../config/jwt.js';
import { auditService } from '../services/audit.service.js';
import { getClientIp, getUserAgent } from '../utils/request.js';

interface AuthRequest extends Request {
  userId?: string;
}

export async function setup2FA(req: AuthRequest, res: Response): Promise<void> {
  try {
    console.log('[2FA-API] POST /2fa/setup, 用户=%s', req.userId);
    const result = await twoFactorService.setup(req.userId!);
    console.log('[2FA-API] setup 完成, 返回 otpauth URL');
    res.json({ success: true, data: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === '2FA_ALREADY_ENABLED') {
      console.warn('[2FA-API] setup 失败: 2FA 已启用');
      res.status(400).json({
        success: false,
        error: { code: '2FA_ALREADY_ENABLED', message: '2FA 已启用，请先禁用以重新设置' },
      });
      return;
    }
    console.error('[2FA-API] setup 异常:', err);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '设置失败' } });
  }
}

export async function verifySetup2FA(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { token } = req.body;
    if (!token || typeof token !== 'string' || token.length !== 6) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '请提供 6 位验证码' },
      });
      return;
    }

    console.log('[2FA-API] POST /2fa/verify-setup, 用户=%s', req.userId);
    const result = await twoFactorService.verifyAndEnable(req.userId!, token);

    if (!result.success) {
      console.warn('[2FA-API] verify-setup 失败: %s', result.code);
      const messages: Record<string, { status: number; message: string }> = {
        ALREADY_ENABLED: { status: 400, message: '2FA 已启用' },
        NOT_SETUP: { status: 400, message: '请先生成 2FA 密钥' },
        INVALID_CODE: { status: 400, message: '验证码无效，请重试' },
      };
      const msg = messages[result.code] ?? { status: 500, message: '未知错误' };
      res.status(msg.status).json({
        success: false,
        error: { code: result.code, message: msg.message },
      });
      return;
    }

    res.json({ success: true, data: { message: '2FA 启用成功' } });
  } catch (err) {
    console.error('[2FA-API] verify-setup 异常:', err);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '验证失败' } });
  }
}

export async function verify2FA(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { token } = req.body;
    if (!token || typeof token !== 'string') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '请提供验证码' },
      });
      return;
    }

    console.log('[2FA-API] POST /2fa/verify, 用户=%s', req.userId);
    const result = await twoFactorService.verify(req.userId!, token);

    if (!result.success) {
      console.warn('[2FA-API] verify 失败: %s', result.code);
      res.status(401).json({
        success: false,
        error: { code: 'INVALID_CODE', message: '验证码无效' },
      });
      return;
    }

    res.json({
      success: true,
      data: {
        verifiedWithBackup: result.verifiedWithBackup ?? false,
      },
    });
  } catch (err) {
    console.error('[2FA-API] verify 异常:', err);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '验证失败' } });
  }
}

export async function disable2FA(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { token } = req.body;
    if (!token || typeof token !== 'string') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '请提供当前验证码' },
      });
      return;
    }

    console.log('[2FA-API] POST /2fa/disable, 用户=%s', req.userId);
    const result = await twoFactorService.disable(req.userId!, token);

    if (!result.success) {
      const messages: Record<string, { status: number; message: string }> = {
        NOT_SETUP: { status: 400, message: '2FA 未启用' },
        INVALID_CODE: { status: 401, message: '验证码无效' },
      };
      const msg = messages[result.code] ?? { status: 500, message: '未知错误' };
      res.status(msg.status).json({
        success: false,
        error: { code: result.code, message: msg.message },
      });
      return;
    }

    console.log('[2FA-API] 2FA 禁用成功, 用户=%s', req.userId);
    res.json({ success: true, data: { message: '2FA 已禁用' } });
  } catch (err) {
    console.error('[2FA-API] disable 异常:', err);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '操作失败' } });
  }
}

export async function regenerateBackupCodes(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { token } = req.body;
    if (!token || typeof token !== 'string') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '请提供当前验证码' },
      });
      return;
    }

    console.log('[2FA-API] POST /2fa/backup-codes/regenerate, 用户=%s', req.userId);
    const codes = await twoFactorService.regenerateBackupCodes(req.userId!, token);

    if (!codes) {
      res.status(401).json({
        success: false,
        error: { code: 'INVALID_CODE', message: '验证码无效或 2FA 未启用' },
      });
      return;
    }

    res.json({ success: true, data: { backupCodes: codes } });
  } catch (err) {
    console.error('[2FA-API] regenerate 异常:', err);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '操作失败' } });
  }
}

/** 2FA 登录验证（不需要 JWT，只需要 userId + 2FA token） */
export async function verify2FALogin(req: Request, res: Response): Promise<void> {
  try {
    const { userId, token } = req.body;
    if (!userId || !token || typeof token !== 'string') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '请提供用户ID和验证码' },
      });
      return;
    }

    console.log('[2FA-API] POST /2fa/verify-login, 用户=%s', userId);
    const result = await twoFactorService.verify(userId, token);

    if (!result.success) {
      console.warn('[2FA-API] verify-login 失败: %s', result.code);
      res.status(401).json({
        success: false,
        error: { code: 'INVALID_CODE', message: '验证码无效' },
      });
      return;
    }

    // 2FA 验证通过，生成 JWT token
    const tokens = generateTokenPair(userId);

    // 获取用户信息
    const userInfo = await authService.getUserById(userId);

    await auditService.log(userId, '2FA_LOGIN', {
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    }).catch(() => {});

    res.json({
      success: true,
      data: {
        ...tokens,
        username: userInfo?.username ?? '',
        role: userInfo?.role ?? 'user',
        verifiedWithBackup: result.verifiedWithBackup ?? false,
      },
    });
  } catch (err) {
    console.error('[2FA-API] verify-login 异常:', err);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '验证失败' } });
  }
}

export async function get2FAStatus(req: AuthRequest, res: Response): Promise<void> {
  try {
    const status = await twoFactorService.getStatus(req.userId!);
    res.json({ success: true, data: status });
  } catch (err) {
    console.error('[2FA-API] status 异常:', err);
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: '查询失败' } });
  }
}