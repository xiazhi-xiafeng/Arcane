# Arcane 密码管理器 —— 项目结构文档

---

## 1. 项目总览

Arcane 采用 **Monorepo** 架构，将前端、后端、共享类型、文档和脚本统一管理在单一仓库中。整个项目以 `d:\trae-cn\Arcane` 为根目录。

```
/arcane
├── /frontend          # React 19 + TypeScript + Vite 前端应用
├── /backend           # Node.js + Express + TypeScript 后端服务
├── /shared            # 前后端共享的类型定义与常量
├── /docs              # 项目文档
├── /scripts           # 构建 / 部署 / 工具脚本
├── .gitignore
├── .trae/
│   └── rules/
│       └── project_rules.md
├── docker-compose.yml
└── README.md
```

---

## 2. 目录详解

### 2.1 `/frontend` — React 前端应用

**定位：** 用户交互层，负责界面渲染、本地加密预处理、状态管理，通过 HTTP API 与后端通信。

**技术栈：** React 19 + TypeScript + Vite + Zustand

```
/frontend
├── /src
│   ├── /components          # 可复用的 UI 组件
│   │   ├── /auth            # 登录、注册、主密码输入
│   │   ├── /vault           # 密码列表、密码卡片、密码表单
│   │   ├── /generator       # 密码生成器弹窗
│   │   ├── /settings        # 设置页面、2FA 配置、导出/导入
│   │   └── /common          # Header、Sidebar、Layout、Loading、ErrorBoundary
│   ├── /pages               # 路由级别页面组件
│   ├── /hooks               # 自定义 React Hooks
│   ├── /services            # API 客户端、加密客户端（本地加解密操作）
│   ├── /stores              # Zustand 状态管理 Store
│   ├── /types               # TypeScript 类型定义
│   ├── /utils               # 通用工具函数
│   └── /assets              # 静态资源（图片、图标、字体）
├── /public                  # 不需要构建处理的静态资源
├── index.html               # 入口 HTML
├── vite.config.ts           # Vite 构建配置
├── tsconfig.json            # TypeScript 编译配置
└── package.json             # 依赖管理、脚本定义
```

#### 各子目录职责说明

| 目录 | 职责 | 关键文件 / 组件示例 |
|------|------|-------------------|
| `components/auth/` | 用户认证相关 UI：登录表单、注册表单、主密码验证界面 | `LoginForm.tsx`, `RegisterForm.tsx`, `MasterPasswordInput.tsx` |
| `components/vault/` | 密码仓库核心 UI：密码条目列表、详情卡片、新增/编辑表单 | `PasswordList.tsx`, `PasswordCard.tsx`, `PasswordForm.tsx` |
| `components/generator/` | 密码生成器：随机密码生成、强度指示器、配置选项 | `PasswordGenerator.tsx`, `StrengthIndicator.tsx` |
| `components/settings/` | 用户设置：安全设置、2FA 配置、数据导出/导入界面 | `SettingsPanel.tsx`, `TwoFactorSetup.tsx`, `ExportImport.tsx` |
| `components/common/` | 全局通用组件：导航栏、侧边栏、布局容器、加载态、错误边界 | `Header.tsx`, `Sidebar.tsx`, `Layout.tsx`, `Loading.tsx`, `ErrorBoundary.tsx` |
| `pages/` | 路由对应的顶层页面组件，组合各业务组件 | `VaultPage.tsx`, `SettingsPage.tsx`, `AuthPage.tsx` |
| `hooks/` | 可复用的 React Hook 逻辑 | `useAuth.ts`, `useVault.ts`, `useEncryption.ts` |
| `services/` | 与后端通信的 API 封装，以及本地 Web Crypto API 加解密 | `apiClient.ts`, `encryptionClient.ts` |
| `stores/` | Zustand 全局状态：认证状态、密码仓库数据、UI 状态 | `authStore.ts`, `vaultStore.ts`, `uiStore.ts` |
| `types/` | 前端专用类型定义 | `vault.ts`, `auth.ts`, `settings.ts` |
| `utils/` | 纯工具函数：格式化、校验、剪贴板操作 | `validators.ts`, `clipboard.ts`, `formatters.ts` |
| `assets/` | 图片、图标、字体等静态资源 | `logo.svg`, `icons/` |

---

### 2.2 `/backend` — Express 后端服务

**定位：** 业务逻辑与数据持久化层，负责用户认证、密码仓库 CRUD、5 层加密服务、SQLite 数据存储。

**技术栈：** Node.js + Express + TypeScript + Drizzle ORM + SQLite

```
/backend
├── /src
│   ├── /controllers          # 路由处理器（HTTP 请求 → 响应）
│   ├── /services             # 业务逻辑层（核心领域逻辑）
│   ├── /middleware            # 中间件（认证、校验、错误处理）
│   ├── /models               # Drizzle ORM 数据模型与类型
│   ├── /routes               # Express 路由定义
│   ├── /crypto               # 5 层加密服务核心
│   │   ├── argon2.ts         # Argon2id 密钥派生
│   │   ├── aes.ts            # AES-256-GCM 对称加密
│   │   ├── serpent.ts        # Serpent-256 对称加密
│   │   ├── hmac.ts           # HMAC-SHA512 消息认证
│   │   ├── shamir.ts         # Shamir 秘密共享
│   │   └── pipeline.ts       # 5 层加密编排调度
│   ├── /config               # 环境配置（端口、密钥、数据库路径等）
│   ├── /utils                # 工具函数
│   └── /types                # 后端类型定义
├── /db                       # SQLite 数据库文件存储
├── /migrations               # Drizzle 数据库迁移文件
├── tsconfig.json             # TypeScript 编译配置
└── package.json              # 依赖管理、脚本定义
```

#### 各子目录职责说明

| 目录 | 职责 | 关键文件 / 示例 |
|------|------|-------------------|
| `controllers/` | HTTP 请求处理：解析参数、调用 Service、构造响应 | `authController.ts`, `vaultController.ts`, `settingsController.ts` |
| `services/` | 核心业务逻辑：用户注册/登录流程、密码条目 CRUD、权限校验 | `authService.ts`, `vaultService.ts`, `settingsService.ts` |
| `middleware/` | 请求/响应拦截：JWT 认证、请求参数校验、统一错误处理 | `authMiddleware.ts`, `validationMiddleware.ts`, `errorHandler.ts` |
| `models/` | Drizzle ORM Schema 定义，映射 SQLite 表结构与 TypeScript 类型 | `user.ts`, `vaultEntry.ts`, `session.ts` |
| `routes/` | Express Router 路由注册，将 URL 映射到 Controller | `authRoutes.ts`, `vaultRoutes.ts`, `settingsRoutes.ts` |
| `crypto/` | **5 层加密体系**核心模块，实现最终安全性保障 | 详见下方 |
| `config/` | 环境变量读取与导出，集中管理配置项 | `index.ts` (读取 `.env`) |
| `utils/` | 后端工具函数：日志、时间格式化、ID 生成等 | `logger.ts`, `helpers.ts` |
| `types/` | 后端专用类型定义 | `express.d.ts`, `api.ts` |

#### 加密子模块 (`crypto/`) 详解

5 层加密架构是本项目最核心的安全特性：

| 模块 | 算法 | 层 | 职责 |
|------|------|----|------|
| `argon2.ts` | Argon2id | 第 1 层 | 将用户主密码派生为高强度加密密钥 |
| `serpent.ts` | Serpent-256 (CTR) | 第 2 层 | 使用派生密钥对数据进行第一轮加密 |
| `aes.ts` | AES-256-GCM | 第 3 层 | 第二轮加密，同时提供认证标签防篡改 |
| `hmac.ts` | HMAC-SHA512 | 第 4 层 | 对密文计算消息认证码，确保完整性 |
| `shamir.ts` | Shamir Secret Sharing (sss) | 第 5 层 | 将密钥分割为多份分片，实现密钥恢复机制 |
| `pipeline.ts` | — | — | **编排层**：按顺序调度上述 5 层加解密流程 |

---

### 2.3 `/shared` — 共享类型与常量

**定位：** 前后端共用的类型定义和常量，确保契约一致性。

```
/shared
├── types.ts          # 共享类型定义（API 请求/响应、用户模型、密码条目等）
└── constants.ts      # 共享常量（错误码、配置常量、枚举值等）
```

| 文件 | 内容示例 |
|------|---------|
| `types.ts` | `User`, `VaultEntry`, `ApiResponse<T>`, `LoginRequest`, `RegisterRequest` |
| `constants.ts` | `ERROR_CODES`, `PASSWORD_MIN_LENGTH`, `SESSION_DURATION`, `MAX_VAULT_ITEMS` |

---

### 2.4 `/docs` — 项目文档

**定位：** 所有项目级文档的集中存放处。

```
/docs
├── 01-architecture-tech-stack.md      # 架构与技术选型文档
├── 02-project-structure.md            # 项目结构文档（本文档）
└── /superpowers
    └── /plans
        └── 2026-06-09-arcane-password-manager.md   # 项目规划
```

---

### 2.5 `/scripts` — 构建与部署脚本

**定位：** 自动化脚本，用于构建、部署、数据库迁移、开发环境初始化等。

```
/scripts
├── dev.sh / dev.ps1            # 开发环境一键启动
├── build.sh / build.ps1        # 生产构建
├── deploy.sh / deploy.ps1      # 部署脚本
├── db-migrate.sh               # 数据库迁移
└── seed.sh                     # 测试数据填充
```

---

### 2.6 根目录关键文件

| 文件 | 用途 |
|------|------|
| `.gitignore` | Git 忽略规则（排除 `node_modules/`、`.env`、`db/` 等） |
| `.trae/rules/project_rules.md` | Trae IDE 项目规则（编码规范、命令约定等） |
| `docker-compose.yml` | Docker 编排配置，用于容器化部署 |
| `README.md` | 项目说明、快速开始指南 |

---

## 3. 模块依赖关系图

```
┌──────────────────────────────────────────────────────────────┐
│                       frontend                               │
│  React 19 + Vite + Zustand                                   │
│                                                              │
│  components ──► pages ──► hooks ──► stores                   │
│       │                         │        │                   │
│       │                         ▼        ▼                   │
│       │                    services   (Zustand)              │
│       │                    /       \                         │
│       │              apiClient   encryptionClient            │
│       │                    │       (local crypto)            │
│       └────────────────────┘                                 │
└──────────────────────────┬───────────────────────────────────┘
                           │  HTTP/HTTPS
                           │  JSON API
                           ▼
┌──────────────────────────────────────────────────────────────┐
│                       backend                                │
│  Express + TypeScript + Drizzle ORM + SQLite                 │
│                                                              │
│  routes ──► controllers ──► services ──► models              │
│    │                           │            │                │
│    │                           ▼            ▼                │
│    │                        crypto/      Drizzle ORM         │
│    │                    ┌──────────────────┐   │             │
│    │                    │ argon2.ts       │   ▼              │
│    │                    │ serpent.ts      │ SQLite           │
│    │                    │ aes.ts          │ (db/)            │
│    │                    │ hmac.ts         │                  │
│    │                    │ shamir.ts       │                  │
│    │                    │ pipeline.ts     │                  │
│    │                    └──────────────────┘                 │
│    ▼                                                         │
│  middleware                                                  │
│  (auth, validation, error)                                  │
└──────────────────────────┬───────────────────────────────────┘
                           │
                           │  import
                           ▼
┌──────────────────────────────────────────────────────────────┐
│                       shared                                 │
│  types.ts  ◄───────►  constants.ts                           │
└──────────────────────────────────────────────────────────────┘
```

### 依赖方向总结

```
shared  ◄──  frontend  (import types & constants)
shared  ◄──  backend   (import types & constants)
              frontend  ──►  backend  (HTTP calls, no code import)
```

- **`shared`** 是唯一的无依赖模块，被前后端共同引用。
- **`frontend`** 依赖 `shared` 获取类型，通过 HTTP 调用 `backend`，不存在代码级依赖。
- **`backend`** 依赖 `shared` 获取类型，其内部 `services/` 调用 `crypto/` 进行加解密，`models/` 通过 Drizzle ORM 操作 SQLite。
- **`docs/`** 与 **`scripts/`** 是独立的辅助模块，不参与运行时依赖。

---

## 4. 请求生命周期示例

以一个简化的"用户添加密码条目"请求为例，说明数据在模块间的流动：

```
 1. 用户在 PasswordForm 输入数据
         │
         ▼
 2. encryptionClient (frontend/services/) 本地加密：
     用户主密码 ─► 本地派生密钥 ─► 加密密码字段
         │
         ▼
 3. apiClient (frontend/services/) 发送 POST /api/vault
         │
         ▼  (HTTPS)
 4. authMiddleware  验证 JWT Token
         │
         ▼
 5. validationMiddleware  校验请求参数
         │
         ▼
 6. vaultController  解析请求，调用 vaultService
         │
         ▼
 7. vaultService  执行业务逻辑，调用 crypto/pipeline
         │
         ▼
 8. pipeline.ts  编排 5 层加密：
     argon2 派生密钥 → serpent 加密 → aes 加密 → hmac 签名 → shamir 分片
         │
         ▼
 9. models (Drizzle)  写入 SQLite
         │
         ▼
10. 返回响应：201 Created
```

---

## 5. 关键设计原则

| 原则 | 说明 |
|------|------|
| **关注点分离** | 前端专注 UI 与本地加密，后端专注业务逻辑与持久化 |
| **单向依赖** | `shared` → `frontend` / `backend`，无循环依赖 |
| **薄 Controller，厚 Service** | Controller 仅做参数解析和响应构造，核心逻辑在 Service 中 |
| **加密前置** | 数据在离开浏览器前已完成本地加密，后端存储的永远是密文 |
| **5 层纵深防御** | 加密不是单一算法，而是多层叠加，单点突破不会导致数据泄露 |