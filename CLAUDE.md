# CLAUDE.md

这个文件为 Claude Code 助手提供项目上下文和配置。

## 项目信息

- **名称**: Arcane (奥术 - 密码管理应用)
- **类型**: Web 全栈应用 (Monorepo)
- **包管理器**: pnpm (workspaces)
- **前端**: React 19 + TypeScript + Material UI 6
- **后端**: Node.js + Express 5 + TypeScript
- **数据库**: SQLite + Drizzle ORM

## 编码偏好

- 使用 TypeScript strict 模式
- 优先使用 `type` 而非 `interface`（Props 除外）
- 禁止使用 `any`，用 `unknown` 替代
- 所有函数声明返回类型
- React 组件使用函数式组件 + 命名导出
- 后端遵循 Controller → Service → Repository 分层

## 安全约束（最高优先级）

- 密码数据必须经5层加密后才能存储
- 禁止在日志/错误中暴露明文密码和密钥
- 加密密钥永不硬编码
- API 端需要 JWT 认证，敏感操作需要 2FA

## 项目结构

```
/frontend  — React SPA
/backend   — Express API
/shared    — 共享 TypeScript 类型
/docs      — 设计文档
```

## 常用命令

```bash
# 前端开发
cd frontend && pnpm dev

# 后端开发
cd backend && pnpm dev

# 代码检查
pnpm lint      # 前端 + 后端
pnpm typecheck # TypeScript 检查
pnpm test      # 跑测试

# 数据库操作
cd backend && pnpm db:generate && pnpm db:migrate
```