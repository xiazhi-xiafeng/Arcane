# Arcane 项目规范

## 项目概述
Arcane 是一个基于 Web 的密码管理应用，采用零知识架构和5层加密体系（Argon2id → AES-256-GCM → Serpent-256 → HMAC-SHA512 → Shamir 秘密共享）。

## 技术栈
- **前端**: React 19 + TypeScript + Material UI (MUI) 6 + Zustand + Vite
- **后端**: Node.js + Express 5 + TypeScript + Drizzle ORM + SQLite
- **安全**: argon2 + AES-256-GCM + serpent + HMAC-SHA512 + Shamir SS

## 开发命令

### 前端 (frontend/)
```bash
pnpm install          # 安装依赖
pnpm dev              # 启动开发服务器
pnpm build            # 生产构建
pnpm lint             # ESLint 检查
pnpm typecheck        # TypeScript 类型检查
pnpm test             # 运行测试
pnpm test:coverage    # 测试覆盖率
```

### 后端 (backend/)
```bash
pnpm install          # 安装依赖
pnpm dev              # 启动开发服务器
pnpm build            # 编译 TypeScript
pnpm lint             # ESLint 检查
pnpm typecheck        # TypeScript 类型检查
pnpm test             # 运行测试
pnpm db:generate      # 生成 Drizzle 迁移
pnpm db:migrate       # 执行数据库迁移
pnpm db:studio        # 启动 Drizzle Studio
```

## 代码规范

### 通用
- 使用 TypeScript strict 模式
- 禁止使用 `any`，使用 `unknown` 替代
- 所有函数必须声明返回类型
- ESLint 零警告才能提交

### 前端
- 组件使用 PascalCase 命名，函数式组件
- Props 接口命名: `ComponentNameProps`
- 使用 Zustand 进行全局状态管理
- 禁止在组件中直接操作 DOM
- 主密码不得持久化存储在 state 中

### 后端
- 遵循 Clean Architecture 分层（Controller → Service → Repository）
- Controller 保持薄层，业务逻辑在 Service
- 所有输入使用 Zod 校验
- 加密操作在独立的 crypto/ 模块中

## 安全规范（最高优先级）
- 所有密码数据必须经过5层加密后才可存储
- 不得在日志中记录任何明文密码或密钥
- API 必须验证 JWT，敏感操作需要 2FA
- 使用 Helmet.js 设置安全 HTTP 头
- 禁止在代码中硬编码密钥、盐值或证书

## Git 规范
- 分支命名: feature/xxx, fix/xxx, chore/xxx
- 提交信息遵循 Conventional Commits 规范
- PR 需要代码审查才能合并到 main
- 禁止提交 .env 文件、node_modules、数据库文件

## 文档索引
- [项目概述](docs/00-project-overview.md)
- [架构和技术栈](docs/01-architecture-tech-stack.md)
- [项目结构](docs/02-project-structure.md)
- [概要设计](docs/03-high-level-design.md)
- [详细设计](docs/04-detailed-design.md)
- [前端规范](docs/05-frontend-standards.md)
- [后端规范](docs/06-backend-standards.md)
- [接口规范](docs/07-api-specification.md)
- [开发规范](docs/08-development-standards.md)
- [数据库设计](docs/09-database-design.md)
- [实现计划](docs/superpowers/plans/2026-06-09-arcane-password-manager.md)