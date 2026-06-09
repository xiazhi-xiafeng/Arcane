import { Router } from 'express';

export const vaultRouter = Router();

vaultRouter.get('/items', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

vaultRouter.post('/items', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

vaultRouter.get('/items/:id', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

vaultRouter.put('/items/:id', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

vaultRouter.delete('/items/:id', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

vaultRouter.post('/export', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});

vaultRouter.post('/import', (_req, res) => {
  res.json({ success: true, data: { message: 'Not implemented yet' } });
});