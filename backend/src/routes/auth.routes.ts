import { Router } from 'express';

export const authRouter = Router();

authRouter.post('/register', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

authRouter.post('/login', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

authRouter.post('/refresh', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

authRouter.post('/2fa/setup', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

authRouter.post('/2fa/verify', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

authRouter.delete('/2fa', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});