import { Router } from 'express';
import { shareItem, unshareItem, getItemShares, getSharedWithMe } from '../controllers/share.controller.js';
import { authMiddleware } from '../middleware/auth.js';

export const shareRouter = Router();

shareRouter.use(authMiddleware);

shareRouter.post('/', shareItem);
shareRouter.delete('/:shareId', unshareItem);
shareRouter.get('/item/:itemId', getItemShares);
shareRouter.get('/shared-with-me', getSharedWithMe);
