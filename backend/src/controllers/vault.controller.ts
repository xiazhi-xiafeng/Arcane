import type { Response } from 'express';
import { vaultService } from '../services/vault.service.js';
import type { AuthRequest } from '../middleware/auth.js';

export async function listItems(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { page, limit, search, tag } = req.query;
    const result = await vaultService.list(req.userId!, {
      page: page ? parseInt(page as string) : 1,
      limit: limit ? parseInt(limit as string) : 20,
      search: search as string,
      tag: tag as string,
    });

    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to list items' },
    });
  }
}

export async function createItem(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { title, username, password, url, notes, tags } = req.body;
    const { masterPassword } = req.body;

    if (!masterPassword) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Master password is required for encryption' },
      });
      return;
    }

    const result = await vaultService.create(req.userId!, masterPassword, {
      title,
      username,
      password,
      url,
      notes,
      tags,
    });

    res.status(201).json({
      success: true,
      data: { id: result.id, createdAt: new Date().toISOString() },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: `Failed to create item: ${msg}` },
    });
  }
}

export async function getItem(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const masterPassword = req.query.masterPassword as string | undefined;

    if (!masterPassword) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Master password is required' },
      });
      return;
    }

    const item = await vaultService.getDecrypted(id, req.userId!, masterPassword);
    res.json({ success: true, data: item });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message === 'VAULT_NOT_FOUND') {
      res.status(404).json({
        success: false,
        error: { code: 'VAULT_NOT_FOUND', message: 'Item not found' },
      });
      return;
    }
    if (message === 'VAULT_DECRYPT_FAILED') {
      res.status(400).json({
        success: false,
        error: { code: 'VAULT_DECRYPT_FAILED', message: 'Decryption failed - wrong master password?' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to get item' },
    });
  }
}

export async function updateItem(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const { masterPassword, ...updates } = req.body;

    if (!masterPassword) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Master password is required' },
      });
      return;
    }

    await vaultService.update(id, req.userId!, masterPassword, updates);
    res.json({ success: true, data: { updatedAt: new Date().toISOString() } });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to update item' },
    });
  }
}

export async function deleteItem(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    await vaultService.delete(id, req.userId!);
    res.json({ success: true, data: { message: 'Item deleted' } });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Failed to delete item' },
    });
  }
}