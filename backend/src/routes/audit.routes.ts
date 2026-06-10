import { Router } from 'express';
import { listAuditLogs } from '../controllers/audit.controller.js';
import { authMiddleware } from '../middleware/auth.js';

export const auditRouter = Router();

auditRouter.use(authMiddleware);
auditRouter.get('/', listAuditLogs);
