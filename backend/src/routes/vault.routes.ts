import { Router } from 'express';
import { listItems, createItem, getItem, updateItem, deleteItem } from '../controllers/vault.controller.js';
import { authMiddleware } from '../middleware/auth.js';

export const vaultRouter = Router();

// 所有 vault 路由都需要认证
vaultRouter.use(authMiddleware);

vaultRouter.get('/items', listItems);
vaultRouter.post('/items', createItem);
vaultRouter.get('/items/:id', getItem);
vaultRouter.put('/items/:id', updateItem);
vaultRouter.delete('/items/:id', deleteItem);

// 导出/导入（预留）
vaultRouter.post('/export', (_req, res) => {
  res.json({ success: true, data: { message: 'Export coming soon' } });
});

vaultRouter.post('/import', (_req, res) => {
  res.json({ success: true, data: { message: 'Import coming soon' } });
});