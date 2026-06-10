# Arcane 部署文档

## 1. 环境要求

| 依赖 | 最低版本 | 说明 |
|------|---------|------|
| Node.js | >= 22 | 推荐 LTS 版本 |
| pnpm | >= 9 | 包管理器 |
| 操作系统 | Windows / macOS / Linux | 跨平台支持 |

## 2. 环境变量配置

复制 `.env.example` 为 `.env`，并根据环境修改：

```bash
cp .env.example .env
```

### 必需变量

| 变量名 | 说明 | 生产环境建议 |
|--------|------|-------------|
| `JWT_ACCESS_SECRET` | Access Token 签名密钥 | `openssl rand -hex 64` 生成 |
| `JWT_REFRESH_SECRET` | Refresh Token 签名密钥 | `openssl rand -hex 64` 生成 |
| `ENCRYPTION_MASTER_KEY` | 加密主密钥 (32字节 hex) | `openssl rand -hex 32` 生成 |
| `DATABASE_URL` | SQLite 数据库文件路径 | 绝对路径，如 `/data/arcane.db` |
| `CORS_ORIGIN` | 前端来源地址 | 实际域名，如 `https://arcane.example.com` |

### 可选变量

| 变量名 | 默认值 | 说明 |
|--------|--------|------|
| `PORT` | `3000` | 后端监听端口 |
| `NODE_ENV` | `development` | 运行环境 (`production` / `development`) |
| `LOG_LEVEL` | `info` | 日志级别 (`debug` / `info` / `warn` / `error`) |
| `ARGON2_MEMORY` | `19456` | Argon2id 内存消耗 (KB) |
| `ARGON2_ITERATIONS` | `2` | Argon2id 迭代次数 |
| `ARGON2_PARALLELISM` | `1` | Argon2id 并行度 |
| `SHAMIR_SHARES` | `5` | Shamir 分片总数 |
| `SHAMIR_THRESHOLD` | `3` | Shamir 恢复阈值 |
| `RATE_LIMIT_AUTH` | `5` | 认证接口速率限制 (请求/分钟) |
| `RATE_LIMIT_API` | `100` | API 接口速率限制 (请求/分钟) |

## 3. 安装与构建

### 3.1 安装依赖

```bash
# 在项目根目录
pnpm install
```

### 3.2 开发模式

```bash
# 同时启动前后端开发服务器
pnpm dev

# 或分别启动
pnpm dev:backend   # 后端 http://localhost:3000
pnpm dev:frontend  # 前端 http://localhost:5173 (自动代理 /api → :3000)
```

### 3.3 生产构建

```bash
# 构建所有包
pnpm build

# 后端构建产物: backend/dist/
# 前端构建产物: frontend/dist/
```

## 4. 启动命令

### 4.1 生产环境启动

```bash
# 后端
cd backend
pnpm start          # node dist/backend/src/index.js

# 前端 (使用任意静态文件服务器)
cd frontend
pnpm preview        # vite preview (仅用于预览)
```

### 4.2 推荐生产部署方案

**后端** — 使用 PM2 管理 Node.js 进程：

```bash
npm install -g pm2
cd backend
pm2 start dist/backend/src/index.js --name arcane-api -i 1
pm2 save
pm2 startup
```

**前端** — 使用 Nginx 反向代理：

```nginx
server {
    listen 443 ssl http2;
    server_name arcane.example.com;

    ssl_certificate     /etc/ssl/arcane.crt;
    ssl_certificate_key /etc/ssl/arcane.key;

    # 前端静态文件
    root /opt/arcane/frontend/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # API 反向代理
    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### 4.3 Docker 部署

项目根目录创建 `Dockerfile`：

```dockerfile
# ---- 构建阶段 ----
FROM node:22-alpine AS builder
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY shared/ shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# ---- 运行阶段 ----
FROM node:22-alpine AS runner
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/backend/node_modules ./backend/node_modules
COPY --from=builder /app/backend/package.json ./backend/
COPY --from=builder /app/frontend/dist ./frontend/dist
COPY --from=builder /app/shared ./shared

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "backend/dist/backend/src/index.js"]
```

`docker-compose.yml`：

```yaml
version: "3.9"
services:
  arcane:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - arcane-data:/data
      - ./.env:/app/.env:ro
    environment:
      - DATABASE_URL=/data/arcane.db
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:3000/api/health"]
      interval: 30s
      timeout: 5s
      retries: 3

volumes:
  arcane-data:
```

> **注意**: PM2 方案适用于裸机/VM 部署。Docker 环境下无需 PM2（容器本身提供进程管理和重启），直接运行 Node.js 进程即可。如需在 Docker 中使用 PM2，需额外安装 `pm2-runtime` 并将 CMD 改为 `pm2-runtime start ...`。

## 5. 数据库

Arcane 使用 SQLite，无需额外数据库服务。数据库文件在首次启动时自动创建。

### 数据库位置

- 默认: `backend/db/arcane.db`（相对路径基于运行目录）
- 生产环境建议使用绝对路径: `/data/arcane.db`

### 数据库迁移

数据库表结构在启动时自动创建（通过 `getDb()` 初始化）。增量迁移（如添加 `expires_at` 列）也在启动时自动执行。

```bash
# 如需手动管理迁移
cd backend
pnpm db:generate   # 生成迁移文件
pnpm db:migrate    # 执行迁移
pnpm db:studio     # 启动 Drizzle Studio 可视化管理
```

### 数据库索引

以下索引在初始化时自动创建：

| 索引名 | 表 | 字段 | 用途 |
|--------|---|------|------|
| `idx_vault_user` | vault_items | (user_id, deleted_at) | 密码项列表查询 |
| `folders_user_id_idx` | folders | (user_id) | 文件夹列表查询 |
| `idx_audit_user_time` | audit_logs | (user_id, created_at DESC) | 审计日志分页查询 |

## 6. 安全配置检查清单

- [ ] `JWT_ACCESS_SECRET` 和 `JWT_REFRESH_SECRET` 已替换为随机强密钥
- [ ] `ENCRYPTION_MASTER_KEY` 已替换为随机 32 字节 hex
- [ ] `NODE_ENV=production`
- [ ] `CORS_ORIGIN` 仅包含实际前端域名
- [ ] HTTPS 已启用（通过 Nginx/Caddy 等反向代理）
- [ ] `.env` 文件权限设置为仅服务账户可读 (`chmod 600 .env`)
- [ ] `.env` 已加入 `.gitignore`（不提交到版本控制）
- [ ] Helmet 安全头已启用（默认开启）
- [ ] 速率限制已配置

## 7. API 端点一览

| 路径前缀 | 说明 | 认证 |
|----------|------|------|
| `/api/v1/auth` | 注册 / 登录 / 刷新令牌 | 部分 |
| `/api/v1/vault` | 密码项 CRUD / 导出导入 / 过期提醒 | JWT |
| `/api/v1/folders` | 文件夹管理 | JWT |
| `/api/v1/audit` | 审计日志查询 | JWT |
| `/api/v1/settings` | 用户设置 | JWT |
| `/api/v1/2fa` | TOTP 两步验证 | JWT |
| `/api/health` | 健康检查 | 无 |

## 8. 测试

```bash
# 运行所有测试
pnpm test

# 后端测试 (56 个)
cd backend && pnpm test

# 前端测试
cd frontend && pnpm test

# 测试覆盖率
pnpm test:coverage
```

### 测试覆盖范围

| 模块 | 测试数 | 说明 |
|------|--------|------|
| 加密流水线 | 37 | 5 层加密/解密、篡改检测、边界情况 |
| 集成测试 | 19 | Auth / Vault / Folder / Audit 服务 |
| 前端组件 | 25 | 页面渲染、交互、状态管理 |

## 9. 日志

核心服务已添加结构化日志，格式为 `[模块名] 方法名() | key=value`：

- `[Auth-Service]` — 注册、登录、2FA
- `[Vault-Service]` — 密码项 CRUD、加密解密、导出导入
- `[Folder-Service]` — 文件夹增删改查
- `[Audit-Service]` — 审计日志记录与查询
- `[VaultPage]` — 前端密码库页面操作
- `[LoginPage]` — 前端登录流程

## 10. 故障排查

### 常见问题

| 问题 | 原因 | 解决方案 |
|------|------|---------|
| `JWT_ACCESS_SECRET is required` | 未配置环境变量 | 检查 `.env` 文件是否存在且包含必需变量 |
| 数据库锁定错误 | SQLite 并发写入 | 确保单进程运行，或增加 WAL 模式 |
| Argon2 哈希超时 | 内存参数过高 | 降低 `ARGON2_MEMORY` 值 |
| CORS 错误 | `CORS_ORIGIN` 配置不匹配 | 确保包含前端实际域名 |
| 前端代理 404 | 后端未启动 | 先启动后端 `pnpm dev:backend` |

### 健康检查

```bash
curl http://localhost:3000/api/health
# 期望: {"status":"ok","timestamp":"..."}
```
