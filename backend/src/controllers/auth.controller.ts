import type { Request, Response } from 'express';
import { authService } from '../services/auth.service.js';
import { auditService } from '../services/audit.service.js';
import { generateTokenPair, verifyRefreshToken } from '../config/jwt.js';
import { getClientIp, getUserAgent } from '../utils/request.js';
import type { AuthRequest } from '../middleware/auth.js';

export async function register(req: Request, res: Response): Promise<void> {
  try {
    const { username, masterPassword, masterPasswordHint } = req.body;

    if (!username || username.length < 2) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '用户名至少需要2个字符' },
      });
      return;
    }

    if (!masterPassword || masterPassword.length < 12) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '主密码至少需要12个字符' },
      });
      return;
    }

    const result = await authService.register({
      username,
      masterPassword,
      passwordHint: masterPasswordHint,
    });
    const tokens = generateTokenPair(result.userId);

    await auditService.log(result.userId, 'REGISTER', {
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    res.status(201).json({
      success: true,
      data: {
        userId: result.userId,
        username: result.username,
        role: result.role,
        ...tokens,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message === 'AUTH_USERNAME_EXISTS') {
      res.status(409).json({
        success: false,
        error: { code: 'USERNAME_EXISTS', message: '用户名已被占用' },
      });
      return;
    }
    console.error('Registration error:', err instanceof Error ? err.message : err);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Registration failed' },
    });
  }
}

export async function login(req: Request, res: Response): Promise<void> {
  try {
    const { username, masterPassword } = req.body;

    if (!username) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '请输入用户名' },
      });
      return;
    }

    if (!masterPassword) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '请输入主密码' },
      });
      return;
    }

    console.info('[AuthController] Login request for user: %s', username);

    const result = await authService.login(username, masterPassword);

    if (result.requires2FA) {
      res.json({
        success: true,
        data: {
          userId: result.userId,
          username: result.username,
          role: result.role,
          requires2FA: true,
        },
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
      data: {
        userId: result.userId,
        username: result.username,
        role: result.role,
        ...tokens,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Login failed';
    if (message === 'AUTH_INVALID_PASSWORD') {
      await auditService.log(req.body.username ?? 'unknown', 'LOGIN_FAILED', {
        ipAddress: getClientIp(req),
        userAgent: getUserAgent(req),
      }).catch(() => {});

      res.status(401).json({
        success: false,
        error: { code: 'AUTH_INVALID_PASSWORD', message: '用户名或主密码错误' },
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
  try {
    const userInfo = await authService.getUserById(req.userId!);
    if (!userInfo) {
      res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'User not found' },
      });
      return;
    }
    res.json({
      success: true,
      data: userInfo,
    });
  } catch {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to get user info' },
    });
  }
}

/** 列出所有用户（管理员） */
export async function listUsers(req: AuthRequest, res: Response): Promise<void> {
  try {
    const userInfo = await authService.getUserById(req.userId!);
    if (!userInfo || userInfo.role !== 'admin') {
      res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: '需要管理员权限' },
      });
      return;
    }
    const users = await authService.listUsers();
    res.json({ success: true, data: users });
  } catch {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to list users' },
    });
  }
}

/** 修改用户角色（管理员） */
export async function updateUserRole(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { userId: targetUserId, role } = req.body;
    if (!targetUserId || !role || !['admin', 'user'].includes(role)) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '参数无效' },
      });
      return;
    }
    await authService.updateUserRole(req.userId!, targetUserId, role as 'admin' | 'user');
    res.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed';
    if (message === 'AUTH_FORBIDDEN') {
      res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: '需要管理员权限' },
      });
      return;
    }
    if (message === 'AUTH_CANNOT_MODIFY_SELF') {
      res.status(400).json({
        success: false,
        error: { code: 'BAD_REQUEST', message: '不能修改自己的角色' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to update role' },
    });
  }
}

/** 验证主密码（解锁保险库用） */
export async function verifyMasterPassword(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { masterPassword } = req.body;
    if (!masterPassword) {
      console.warn('[Auth] verifyMasterPassword: 缺少主密码参数, userId=%s', req.userId);
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '请输入主密码' },
      });
      return;
    }
    console.log('[Auth] verifyMasterPassword: 开始验证, userId=%s', req.userId);
    const valid = await authService.verifyMasterPassword(req.userId!, masterPassword);
    console.log('[Auth] verifyMasterPassword: 验证结果=%s, userId=%s', valid, req.userId);
    res.json({ success: true, data: { valid } });
  } catch (err) {
    console.error('[Auth] verifyMasterPassword: 验证异常, userId=%s, error=%s', req.userId, (err as Error).message);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: '验证失败' },
    });
  }
}

/** 删除用户（管理员） */
export async function deleteUser(req: AuthRequest, res: Response): Promise<void> {
  try {
    const targetUserId = req.params.userId as string;
    if (!targetUserId) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: '缺少用户 ID' },
      });
      return;
    }
    await authService.deleteUser(req.userId!, targetUserId);
    res.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed';
    if (message === 'AUTH_FORBIDDEN') {
      res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: '需要管理员权限' },
      });
      return;
    }
    if (message === 'AUTH_CANNOT_DELETE_SELF') {
      res.status(400).json({
        success: false,
        error: { code: 'BAD_REQUEST', message: '不能删除自己' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to delete user' },
    });
  }
}
