import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { authRouter } from './routes/auth.routes.js';
import { vaultRouter } from './routes/vault.routes.js';
import { settingsRouter } from './routes/settings.routes.js';
import { twoFactorRouter } from './routes/2fa.routes.js';
import { folderRouter } from './routes/folder.routes.js';
import { auditRouter } from './routes/audit.routes.js';
import { shareRouter } from './routes/share.routes.js';
import { errorHandler } from './middleware/errorHandler.js';

// 全局未处理异常捕获
process.on('unhandledRejection', (reason) => {
  console.error('[FATAL] Unhandled Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[FATAL] Uncaught Exception:', err.message);
});

const app = express();
const PORT = process.env.PORT || 3000;

// 安全中间件
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https://chart.googleapis.com"],
      connectSrc: [
        "'self'",
        // Vite HMR WebSocket (仅开发环境)
        ...(process.env.NODE_ENV !== 'production' ? ['ws://localhost:5173'] : []),
      ],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
}));
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));

// 请求解析
app.use(express.json({ limit: '10mb' }));

// 路由
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/vault', vaultRouter);
app.use('/api/v1/folders', folderRouter);
app.use('/api/v1/audit', auditRouter);
app.use('/api/v1/settings', settingsRouter);
app.use('/api/v1/2fa', twoFactorRouter);
app.use('/api/v1/share', shareRouter);

// 健康检查
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 错误处理
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Arcane API server running on port ${PORT}`);
});

export default app;