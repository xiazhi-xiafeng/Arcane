import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.js';

export const settingsRouter = Router();

settingsRouter.use(authMiddleware);

settingsRouter.get('/', (_req, res) => {
  res.json({ success: true, data: { theme: 'light', clipboardTimeout: 30 } });
});

settingsRouter.put('/', (_req, res) => {
  res.json({ success: true, data: { message: 'Settings updated' } });
});

settingsRouter.post('/change-password', (_req, res) => {
  res.json({ success: true, data: { message: 'Password change coming soon' } });
});