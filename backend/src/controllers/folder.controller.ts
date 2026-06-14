import type { Response } from 'express';
import { folderService } from '../services/folder.service.js';
import type { AuthRequest } from '../middleware/auth.js';

export async function listFolders(req: AuthRequest, res: Response): Promise<void> {
  try {
    const vaultId = req.query.vaultId as string | undefined;
    console.info('[Folder-Controller] listFolders() | userId=%s | vaultId=%s', req.userId, vaultId ?? '-');
    // vaultId="" 表示个人文件夹（vaultId IS NULL），vaultId="xxx" 表示指定密码库
    const result = await folderService.list(req.userId!, vaultId === '' ? null : vaultId || undefined);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to list folders' },
    });
  }
}

export async function createFolder(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { name, icon, color, vaultId } = req.body;
    console.info('[Folder-Controller] createFolder() | userId=%s | name=%s | vaultId=%s', req.userId, name, vaultId ?? '-');

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Folder name is required' },
      });
      return;
    }

    const result = await folderService.create(req.userId!, {
      name: name.trim(),
      icon,
      color,
      vaultId: vaultId || null,
    });

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to create folder' },
    });
  }
}

export async function updateFolder(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const { name, icon, color } = req.body;

    const result = await folderService.update(id, req.userId!, {
      name: name?.trim(),
      icon,
      color,
    });

    res.json({ success: true, data: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'FOLDER_NOT_FOUND') {
      res.status(404).json({
        success: false,
        error: { code: 'FOLDER_NOT_FOUND', message: 'Folder not found' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to update folder' },
    });
  }
}

export async function deleteFolder(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await folderService.delete(id, req.userId!);
    res.json({ success: true, data: { message: 'Folder deleted' } });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to delete folder' },
    });
  }
}

export async function reorderFolders(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { orderedIds } = req.body;

    if (!Array.isArray(orderedIds)) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'orderedIds must be an array' },
      });
      return;
    }

    await folderService.reorder(req.userId!, orderedIds);
    res.json({ success: true, data: { message: 'Folders reordered' } });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to reorder folders' },
    });
  }
}