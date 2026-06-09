import { Router } from 'express';
import { register, login, refresh, getMe } from '../controllers/auth.controller.js';
import { authMiddleware } from '../middleware/auth.js';

export const authRouter = Router();

authRouter.post('/register', register);
authRouter.post('/login', login);
authRouter.post('/refresh', refresh);
authRouter.get('/me', authMiddleware, getMe);

// 2FA 端点（预留）
authRouter.post('/2fa/setup', authMiddleware, (_req, res) => {
  res.json({ success: true, data: { message: '2FA setup coming soon' } });
});

authRouter.post('/2fa/verify', authMiddleware, (_req, res) => {
  res.json({ success: true, data: { message: '2FA verification coming soon' } });
});

authRouter.delete('/2fa', authMiddleware, (_req, res) => {
  res.json({ success: true, data: { message: '2FA disable coming soon' } });
});