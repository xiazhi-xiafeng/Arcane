# Arcane 密码管理应用 — 实现计划

**日期**: 2026-06-09
**状态**: 已审批

## 目标

构建一个 Web 全栈密码管理应用，使用5层加密体系保护用户密码数据，采用零知识架构确保服务端无法解密用户数据。

## 架构

```
┌──────────────────────────────────────────────────────┐
│                    Frontend (React 19 + TS)           │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌─────────┐ │
│  │ Vault UI │ │Generator │ │ Settings │ │ Auth UI │ │
│  └────┬─────┘ └────┬─────┘ └────┬─────┘ └────┬────┘ │
│       └─────────────┴────────────┴────────────┘      │
│                        │ API Client (Axios)          │
└────────────────────────┼──────────────────────────────┘
                         │ HTTPS + JWT
┌────────────────────────┼──────────────────────────────┐
│              Backend (Node.js + Express + TS)         │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────────┐  │
│  │Auth API  │ │Vault API │ │ Encryption Service   │  │
│  │JWT+2FA   │ │CRUD      │ │ Argon2id→AES256GCM   │  │
│  │          │ │          │ │ →Serpent256→HMAC     │  │
│  │          │ │          │ │ →ShamirSS            │  │
│  └────┬─────┘ └────┬─────┘ └──────────┬───────────┘  │
│       └─────────────┴─────────────────┘               │
│                        │ SQLite                       │
└────────────────────────┼──────────────────────────────┘
```

## 技术栈

| 层 | 技术 |
|----|------|
| 前端框架 | React 19 + TypeScript 5 |
| UI 库 | Material UI (MUI) 6 |
| 状态管理 | Zustand |
| HTTP 客户端 | Axios |
| 路由 | React Router v7 |
| 构建工具 | Vite 6 |
| 后端框架 | Express 5 + TypeScript |
| ORM | Drizzle ORM |
| 数据库 | SQLite (better-sqlite3) |
| 认证 | JWT + TOTP (otplib) |
| 加密 | Argon2id, AES-256-GCM, Serpent-256, HMAC-SHA512, Shamir SS |
| 验证 | Zod |

## 5层加密流程

```
Plaintext Password
    │
    ▼
[1] Argon2id KDF
    ├─ Input: MasterPassword + Salt(32B random)
    ├─ Output: 256-bit Derived Key
    │
    ▼
[2] AES-256-GCM Encrypt
    ├─ Input: Plaintext + DerivedKey + IV(12B random)
    ├─ Output: Ciphertext + AuthTag(16B)
    │
    ▼
[3] Serpent-256 Encrypt
    ├─ Input: AES Ciphertext + SecondKey + IV(16B)
    ├─ Output: Double-encrypted Ciphertext
    │
    ▼
[4] HMAC-SHA512 Sign
    ├─ Input: Double-Ciphertext + HMACKey
    ├─ Output: Ciphertext + HMAC Signature(64B)
    │
    ▼
[5] Shamir Secret Sharing
    ├─ Input: Encryption Keys
    ├─ Output: N key shards (N=5, M=3)
    │
    ▼
Storage: EncryptedData | Salt | AES-IV | Serpent-IV | HMAC | Shards[]
```

## 任务分解

### Phase 1: 项目初始化
- [ ] 1.1 初始化前端 Vite + React + TS 项目
- [ ] 1.2 初始化后端 Express + TS 项目
- [ ] 1.3 创建 monorepo 结构（/frontend, /backend）
- [ ] 1.4 配置 ESLint + Prettier + .gitignore
- [ ] 1.5 编写所有文档到 docs/

### Phase 2: 加密核心
- [ ] 2.1 实现 Argon2id 密钥派生模块
- [ ] 2.2 实现 AES-256-GCM 加密/解密模块
- [ ] 2.3 实现 Serpent-256 加密/解密模块
- [ ] 2.4 实现 HMAC-SHA512 签名/验证模块
- [ ] 2.5 实现 Shamir 秘密共享模块
- [ ] 2.6 整合5层加密流水线

### Phase 3: 后端
- [ ] 3.1 数据库 Schema 设计 + Drizzle ORM 配置
- [ ] 3.2 用户注册/登录 API（JWT 认证）
- [ ] 3.3 密码项 CRUD API
- [ ] 3.4 加密导出/导入 API
- [ ] 3.5 TOTP 2FA 配置/验证 API
- [ ] 3.6 输入验证 + 错误处理

### Phase 4: 前端
- [ ] 4.1 项目布局 + 路由配置
- [ ] 4.2 主密码认证页面
- [ ] 4.3 密码保险库主页（列表/搜索/筛选）
- [ ] 4.4 密码添加/编辑表单
- [ ] 4.5 密码生成器对话框
- [ ] 4.6 设置页面（2FA、导出/导入）
- [ ] 4.7 剪贴板管理 + 自动清除

### Phase 5: 测试与完成
- [ ] 5.1 加密模块单元测试
- [ ] 5.2 API 集成测试
- [ ] 5.3 前端组件测试
- [ ] 5.4 安全审计

## 自审

- [x] 规范覆盖：所有用户需求有对应任务
- [x] 无占位符：每个任务有明确的可交付成果
- [x] 类型一致性：前后端 TypeScript 类型共享
- [x] 加密方案：5层加密完整定义，无歧义