import type { Request, Response } from 'express';
import { authService } from '../services/auth.service.js';
import { generateTokenPair, verifyRefreshToken } from '../config/jwt.js';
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

    res.status(201).json({
      success: true,
      data: { userId: result.userId, ...tokens },
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Registration failed' },
    });
  }
}

export async function login(req: Request, res: Response): Promise<void> {
  try {
    const { masterPassword } = req.body;

    if (!masterPassword) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Master password is required' },
      });
      return;
    }

    const result = await authService.login(masterPassword);

    if (result.requires2FA) {
      res.json({
        success: true,
        data: { userId: result.userId, requires2FA: true },
      });
      return;
    }

    const tokens = generateTokenPair(result.userId);
    res.json({
      success: true,
      data: { userId: result.userId, ...tokens },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Login failed';
    if (message === 'AUTH_INVALID_PASSWORD') {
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