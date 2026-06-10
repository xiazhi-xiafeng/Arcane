import { Router } from 'express';
import { listItems, createItem, getItem, updateItem, deleteItem, getTags, getExpiring, searchByUrl, exportItems, importItems } from '../controllers/vault.controller.js';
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
vaultRouter.get('/expiring', getExpiring);
vaultRouter.get('/search-by-url', searchByUrl);
vaultRouter.get('/export', exportItems);
vaultRouter.post('/import', importItems);