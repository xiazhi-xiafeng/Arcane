import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import { fileURLToPath } from 'url';
import { authRouter } from './routes/auth.routes.js';
import { vaultRouter } from './routes/vault.routes.js';
import { settingsRouter } from './routes/settings.routes.js';
import { twoFactorRouter } from './routes/2fa.routes.js';
import { folderRouter } from './routes/folder.routes.js';
import { auditRouter } from './routes/audit.routes.js';
import { orgRouter } from './routes/org.routes.js';
import { errorHandler } from './middleware/errorHandler.js';
import { auditService } from './services/audit.service.js';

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
app.use('/api/v1/org', orgRouter);

// 健康检查
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 生产环境：提供前端静态文件
if (process.env.NODE_ENV === 'production') {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  app.use(express.static(frontendDist));
  // SPA fallback：非 /api 路由返回 index.html
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) {
      res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'API endpoint not found' } });
      return;
    }
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

// 错误处理
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Arcane API server running on port ${PORT}`);
  // 启动时清理一次
  void auditService.cleanup();
  // 每天零点清理过期审计日志（保留90天）
  const msUntilMidnight = (() => {
    const now = new Date();
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    return midnight.getTime() - now.getTime();
  })();
  setTimeout(() => {
    void auditService.cleanup();
    setInterval(() => { void auditService.cleanup(); }, 24 * 60 * 60 * 1000);
  }, msUntilMidnight);
});

export default app;