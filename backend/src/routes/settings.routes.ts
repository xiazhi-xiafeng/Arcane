import { Router } from 'express';

export const settingsRouter = Router();

settingsRouter.get('/', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

settingsRouter.put('/', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

settingsRouter.post('/change-password', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});