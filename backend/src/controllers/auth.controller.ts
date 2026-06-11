import type { Request, Response } from 'express';
import { authService } from '../services/auth.service.js';
import { auditService } from '../services/audit.service.js';
import { generateTokenPair, verifyRefreshToken } from '../config/jwt.js';
import { getClientIp, getUserAgent } from '../utils/request.js';
import { getDb } from '../config/database.js';
import { users } from '../models/schema.js';
import { desc } from 'drizzle-orm';
import type { AuthRequest } from '../middleware/auth.js';

export async function register(req: Request, res: Response): Promise<void> {
  try {
    const { masterPassword, masterPasswordHint } = req.body;

    if (!masterPassword || masterPassword.length < 12) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Master password must be at least 12 characters' },
      });
      return;
    }

    const result = await authService.register({ masterPassword, passwordHint: masterPasswordHint });
    const tokens = generateTokenPair(result.userId);

    await auditService.log(result.userId, 'REGISTER', {
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    res.status(201).json({
      success: true,
      data: { userId: result.userId, ...tokens },
    });
  } catch (err) {
    console.error('Registration error:', err instanceof Error ? err.message : 'Unknown error');
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Registration failed' },
    });
  }
}

export async function login(req: Request, res: Response): Promise<void> {
  try {
    const { userId, masterPassword } = req.body;

    if (!masterPassword) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Master password is required' },
      });
      return;
    }

    // 如果没有提供 userId，尝试单用户模式（查找最新注册的用户）
    let resolvedUserId = userId;
    if (!resolvedUserId) {
      const db = getDb();
      const rows = await db.select({ id: users.id }).from(users).orderBy(desc(users.createdAt)).limit(1);
      if (rows.length === 0) {
        res.status(401).json({
          success: false,
          error: { code: 'AUTH_NO_USER', message: 'No vault found. Please create one first.' },
        });
        return;
      }
      resolvedUserId = rows[0].id;
    }

    console.info(`[AuthController] Login request received, userId: ${resolvedUserId}`);

    const result = await authService.login(resolvedUserId, masterPassword);

    if (result.requires2FA) {
      res.json({
        success: true,
        data: { userId: result.userId, requires2FA: true },
      });
      return;
    }

    const tokens = generateTokenPair(result.userId);

    await auditService.log(result.userId, 'LOGIN', {
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    res.json({
      success: true,
      data: { userId: result.userId, ...tokens },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Login failed';
    if (message === 'AUTH_INVALID_PASSWORD') {
      // 记录登录失败
      await auditService.log(req.body.userId ?? 'unknown', 'LOGIN_FAILED', {
        ipAddress: getClientIp(req),
        userAgent: getUserAgent(req),
      }).catch(() => {});

      res.status(401).json({
        success: false,
        error: { code: 'AUTH_INVALID_PASSWORD', message: 'Invalid master password' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Login failed' },
    });
  }
}

export async function refresh(req: Request, res: Response): Promise<void> {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Refresh token is required' },
      });
      return;
    }

    const payload = verifyRefreshToken(refreshToken);
    const tokens = generateTokenPair(payload.userId);

    res.json({ success: true, data: tokens });
  } catch {
    res.status(401).json({
      success: false,
      error: { code: 'AUTH_INVALID_TOKEN', message: 'Invalid refresh token' },
    });
  }
}

export async function getMe(req: AuthRequest, res: Response): Promise<void> {
  res.json({
    success: true,
    data: { userId: req.userId },
  });
}