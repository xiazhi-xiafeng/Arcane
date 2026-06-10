import { Router } from 'express';
import { listItems, createItem, getItem, updateItem, deleteItem, getTags, exportItems, importItems } from '../controllers/vault.controller.js';
import { authMiddleware } from '../middleware/auth.js';

export const vaultRouter = Router();

// 所有 vault 路由都需要认证
vaultRouter.use(authMiddleware);

vaultRouter.get('/items', listItems);
vaultRouter.post('/items', createItem);
vaultRouter.get('/items/:id', getItem);
vaultRouter.put('/items/:id', updateItem);
vaultRouter.delete('/items/:id', deleteItem);
vaultRouter.get('/tags', getTags);
vaultRouter.get('/export', exportItems);
vaultRouter.post('/import', importItems);