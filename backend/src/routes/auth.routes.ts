import { Router } from 'express';
import { register, login, refresh, getMe, listUsers, updateUserRole, deleteUser, verifyMasterPassword } from '../controllers/auth.controller.js';
import { authMiddleware } from '../middleware/auth.js';

export const authRouter = Router();

authRouter.post('/register', register);
authRouter.post('/login', login);
authRouter.post('/refresh', refresh);

// 以下路由需要 JWT 认证
authRouter.use(authMiddleware);

authRouter.get('/me', getMe);
authRouter.post('/verify-master-password', verifyMasterPassword);
authRouter.get('/users', listUsers);
authRouter.put('/users/role', updateUserRole);
authRouter.delete('/users/:userId', deleteUser);
