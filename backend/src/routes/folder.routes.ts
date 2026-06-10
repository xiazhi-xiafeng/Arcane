import { Router } from 'express';
import {
  listFolders,
  createFolder,
  updateFolder,
  deleteFolder,
  reorderFolders,
} from '../controllers/folder.controller.js';
import { authMiddleware } from '../middleware/auth.js';

export const folderRouter = Router();

// 所有文件夹路由都需要认证
folderRouter.use(authMiddleware);

folderRouter.get('/', listFolders);
folderRouter.post('/', createFolder);
folderRouter.put('/:id', updateFolder);
folderRouter.delete('/:id', deleteFolder);
folderRouter.put('/reorder', reorderFolders);