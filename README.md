# Arcane - 密码管理应用

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/typescript-%5E5.0-blue)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/react-19.x-61dafb)](https://react.dev/)
[![Node](https://img.shields.io/badge/node-%3E%3D22-green)](https://nodejs.org/)

一个使用 **5层加密体系** 的 Web 全栈密码管理应用，采用零知识架构确保服务端永远无法解密你的数据。

## 核心技术亮点

```
主密码
  ↓
[1] Argon2id 密钥派生      ← 抗GPU/ASIC暴力破解
  ↓
[2] AES-256-GCM 加密       ← NSA批准的最高级别对称加密
  ↓
[3] Serpent-256 级联加密   ← 不同算法纵深防御
  ↓
[4] HMAC-SHA512 签名       ← 完整性验证，防篡改
  ↓
[5] Shamir 秘密共享        ← N=5分片，M=3可恢复
  ↓
密文存储到 SQLite
```

## 功能特性

- **密码保险库** — CRUD 操作，支持搜索、筛选、标签分类
- **随机密码生成器** — CSPRNG 安全随机，可自定义字符集和长度
- **密码强度检测** — 基于熵值计算的实时强度评估
- **双因素认证** — 可选 TOTP 2FA（Google Authenticator 兼容）
- **加密导出/导入** — 支持 JSON/CSV 格式的加密数据迁移
- **剪贴板自动清除** — 30秒后自动清空剪贴板
- **操作审计日志** — 记录所有关键操作的完整审计追踪

## 技术栈

| 层 | 技术 |
|----|------|
| 前端框架 | React 19 + TypeScript 5 |
| UI 库 | Material UI (MUI) 6 |
| 状态管理 | Zustand |
| 路由 | React Router v7 |
| 构建工具 | Vite 6 |
| 后端框架 | Express 5 + TypeScript |
| ORM | Drizzle ORM |
| 数据库 | SQLite (better-sqlite3) |
| 认证 | JWT + TOTP (otplib) |
| 验证 | Zod |

## 快速开始

### 前置要求

- Node.js >= 22
- pnpm >= 9

### 安装与运行

```bash
# 克隆项目
git clone <repo-url> && cd Arcane

# 安装依赖
pnpm install

# 配置环境变量
cp .env.example .env
# 编辑 .env 填入必要的密钥

# 初始化数据库
cd backend && pnpm db:generate && pnpm db:migrate && cd ..

# 启动开发服务器
pnpm dev
```

前端: http://localhost:5173
后端 API: http://localhost:3000/api/v1

### Docker 部署

```bash
# 1. 配置环境变量
cp .env.example .env

# 2. 生成密钥并填入 .env
node -e "const c=require('crypto');console.log('JWT_ACCESS_SECRET='+c.randomBytes(64).toString('hex'));console.log('JWT_REFRESH_SECRET='+c.randomBytes(64).toString('hex'));console.log('ENCRYPTION_MASTER_KEY='+c.randomBytes(32).toString('hex'));console.log('VAULT_KEY_ENCRYPTION_KEY='+c.randomBytes(32).toString('hex'))"

# 3. 修改 CORS_ORIGIN 为你的访问地址
# 4. 构建并启动
docker compose up -d

# 5. 访问
# http://localhost:3000
```

数据持久化在 Docker volume `arcane-data` 中，备份命令：
```bash
docker cp arcane:/app/backend/db/arcane.db ./backup/
```

## 项目结构

```
Arcane/
├── frontend/           # React SPA 前端
├── backend/            # Express API 后端
├── shared/             # 共享 TypeScript 类型
├── docs/               # 设计文档
│   ├── 00-project-overview.md
│   ├── 01-architecture-tech-stack.md
│   ├── 02-project-structure.md
│   ├── 03-high-level-design.md
│   ├── 04-detailed-design.md
│   ├── 05-frontend-standards.md
│   ├── 06-backend-standards.md
│   ├── 07-api-specification.md
│   ├── 08-development-standards.md
│   └── 09-database-design.md
└── .trae/rules/        # 项目开发规范
```

## 安全说明

Arcane 采用零知识架构：
- 所有加密操作在本地/服务端加密模块完成
- 数据库仅存储加密后的密文
- 服务器管理员无法解密用户数据
- 加密密钥通过 Argon2id 从主密码派生，永不存储

## 许可证

MIT License