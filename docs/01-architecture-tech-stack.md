# Arcane 密码管理器 —— 架构与技术选型文档

---

## 1. 系统架构总览

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                            用 户 层 (User Layer)                             │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐ │
│  │  Web 端  │  │ 桌面客户端 │  │  浏览器   │  │  移动端   │  │  CLI 工具    │ │
│  │ (主入口) │  │ (Electron)│  │  扩展    │  │  (PWA)   │  │  (运维/高级) │ │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────┬───────┘ │
└───────┼─────────────┼─────────────┼─────────────┼───────────────┼──────────┘
        │             │             │             │               │
        └─────────────┴─────────────┴─────────────┴───────────────┘
                                  │
                    HTTPS / TLS 1.3 + HSTS
                                  │
┌─────────────────────────────────┼─────────────────────────────────────────┐
│                        网 关 层 (Gateway Layer)                             │
│                    ┌────────────┴────────────┐                             │
│                    │   Nginx 反向代理网关     │                             │
│                    │  - 路由分发              │                             │
│                    │  - 速率限制 (Rate Limit) │                             │
│                    │  - SSL 终结              │                             │
│                    │  - 静态资源缓存          │                             │
│                    │  - 请求体大小限制        │                             │
│                    └────────────┬────────────┘                             │
└─────────────────────────────────┼──────────────────────────────────────────┘
                                  │
                    ┌─────────────┴─────────────┐
                    │                           │
          ┌─────────┴─────────┐     ┌──────────┴──────────┐
          │  静态资源服务      │     │   API 应用服务器     │
          │  (Nginx Static)   │     │  (Express 5 集群)   │
          └───────────────────┘     └──────────┬──────────┘
                                               │
┌──────────────────────────────────────────────┼─────────────────────────────┐
│                       服 务 层 (Service Layer)                               │
│                                              │                              │
│  ┌───────────────────────────────────────────┴───────────────────────────┐ │
│  │                      Express 5 应用服务器集群                           │ │
│  │  ┌───────────────┐ ┌──────────────┐ ┌──────────────┐ ┌─────────────┐  │ │
│  │  │  认证中间件    │ │  权限中间件   │ │  校验中间件   │ │  日志中间件  │  │ │
│  │  │  (Auth MW)    │ │  (ACL MW)    │ │ (Zod Valid.) │ │  (Logger)   │  │ │
│  │  └───────────────┘ └──────────────┘ └──────────────┘ └─────────────┘  │ │
│  │                                                                        │ │
│  │  ┌──────────────────────────────────────────────────────────────────┐ │ │
│  │  │                      业 务 模 块                                  │ │ │
│  │  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────┐ │ │ │
│  │  │  │ 用户管理 │ │ 密码库   │ │ 加密服务 │ │ 分享服务 │ │审计日志│ │ │ │
│  │  │  │ Users    │ │ Vault    │ │ Crypto   │ │ Sharing  │ │ Audit  │ │ │ │
│  │  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └────────┘ │ │ │
│  │  └──────────────────────────────────────────────────────────────────┘ │ │
│  └────────────────────────────────┬──────────────────────────────────────┘ │
└───────────────────────────────────┼────────────────────────────────────────┘
                                    │
┌───────────────────────────────────┼────────────────────────────────────────┐
│                       数 据 层 (Data Layer)                                  │
│                    ┌──────────────┴──────────────┐                          │
│                    │        Drizzle ORM          │                          │
│                    │   (类型安全数据库访问层)     │                          │
│                    └──────────────┬──────────────┘                          │
│                                   │                                         │
│                    ┌──────────────┴──────────────┐                          │
│                    │    better-sqlite3 (SQLite)  │                          │
│                    │  - WAL 模式                │                          │
│                    │  - 加密扩展 (SQLCipher)    │                          │
│                    │  - 定期备份                │                          │
│                    └─────────────────────────────┘                          │
└────────────────────────────────────────────────────────────────────────────┘
```

### 架构分层说明

| 层 | 职责 | 关键约束 |
|---|---|---|
| 用户层 | 多端入口，本地加密与解密 | 私钥永不出客户端 |
| 网关层 | 流量入口，TLS 终结，安全防护 | 不接触明文数据 |
| 服务层 | 业务逻辑，身份认证，数据持久化 | 零知识原则，服务端无解密能力 |
| 数据层 | 数据存储，备份，加密存储 | 数据库文件级加密 |

---

## 2. 技术栈明细

### 2.1 前端技术栈

| 技术 | 版本 | 用途 | 选型理由 |
|---|---|---|---|
| **React** | 19 | UI 框架 | 生态成熟，社区庞大，并发特性（Suspense/Transitions）提升 UX |
| **TypeScript** | 5.x | 类型系统 | 静态类型检查减少运行时错误，提升可维护性 |
| **Material UI** | 6 | 组件库 | 开箱即用的设计系统，内置无障碍支持，企业级组件 |
| **Zustand** | 5.x | 状态管理 | 轻量（~1KB）、无 boilerplate、基于 hook、支持持久化中间件 |
| **Axios** | 1.x | HTTP 客户端 | 拦截器机制适合统一处理 token 刷新，请求/响应转换 |
| **React Router** | v7 | 路由管理 | 声明式路由，支持懒加载、loader/action 模式 |
| **Vite** | 6 | 构建工具 | 秒级 HMR，原生 ESM，Rollup 打包，开发体验最佳 |
| **React Hook Form** | 7.x | 表单管理 | 性能优异（非受控组件），与 Zod 集成验证 |
| **i18next** | 24.x | 国际化 | 支持命名空间、懒加载、ICU 消息格式 |

### 2.2 后端技术栈

| 技术 | 版本 | 用途 | 选型理由 |
|---|---|---|---|
| **Node.js** | 22 LTS | 运行时 | 非阻塞 I/O 适合 I/O 密集型，前后端统一语言 |
| **Express** | 5 | Web 框架 | 成熟稳定，中间件生态丰富，v5 原生支持 async/await |
| **TypeScript** | 5.x | 类型系统 | 与前端共享类型定义，端到端类型安全 |
| **Drizzle ORM** | 0.38+ | 数据库 ORM | 类型安全，零运行时开销，SQL-like API，迁移简单 |
| **better-sqlite3** | 11.x | 数据库引擎 | 同步 API 简化代码，比异步 SQLite 驱动快 2-5 倍 |
| **Zod** | 3.x | 运行时校验 | 前后端共享 schema，类型推导，组合式校验 |
| **Winston** | 3.x | 日志系统 | 结构化日志，多 transport，日志级别控制 |

### 2.3 安全与加密技术栈

| 技术 | 用途 | 算法/标准 | 说明 |
|---|---|---|---|
| **argon2** | 主密码哈希 | argon2id (t=3, m=65536, p=4) | 对抗 GPU/ASIC 攻击，OWASP 推荐 |
| **AES-256-GCM** | 对称加密（主） | AES-256, GCM 模式 | NIST 标准，认证加密，抗篡改 |
| **Serpent** | 对称加密（辅） | Serpent-256, CTR 模式 | 备选算法，比 AES 更保守的安全边际 |
| **HMAC-SHA512** | 消息认证码 | HMAC, SHA-512 | 数据完整性校验，防篡改 |
| **secrets.js** | 密钥分片 | Shamir 秘密共享 (3-of-5) | 主密码恢复方案，分片存储 |
| **jsonwebtoken** | 身份令牌 | RS256 / ES256 | 无状态认证，非对称签名 |
| **otplib** | 双因素认证 | TOTP (RFC 6238) | 标准 2FA 实现，30 秒窗口 |

### 2.4 开发与运维工具

| 工具 | 用途 | 说明 |
|---|---|---|
| **ESLint** | 代码风格检查 | flat config，TypeScript 规则集 |
| **Prettier** | 代码格式化 | 统一代码风格 |
| **Vitest** | 单元/集成测试 | 与 Vite 共享配置，速度快 |
| **Playwright** | E2E 测试 | 跨浏览器测试，支持 trace 回放 |
| **Husky** | Git hooks | pre-commit lint，pre-push test |
| **Docker** | 容器化 | 多阶段构建，distroless 基础镜像 |
| **Docker Compose** | 本地编排 | 开发环境一键启动 |
| **GitHub Actions** | CI/CD | 自动化测试、构建、部署流水线 |

---

## 3. 部署架构

```
                              Internet
                                  │
                                  ▼
                    ┌──────────────────────────┐
                    │   Cloudflare DNS / CDN   │
                    │   - DDoS 防护            │
                    │   - 全球 CDN 加速        │
                    │   - 边缘缓存静态资源     │
                    └────────────┬─────────────┘
                                 │
                    ┌────────────┴─────────────┐
                    │   Nginx 反向代理容器     │
                    │   - TLS 1.3 终结         │
                    │   - Let's Encrypt 证书   │
                    │   - HSTS 强制            │
                    │   - CSP / X-Frame 安全头 │
                    └────────────┬─────────────┘
                                 │
              ┌──────────────────┼──────────────────┐
              │                  │                  │
    ┌─────────┴─────────┐ ┌─────┴─────┐ ┌─────────┴─────────┐
    │  API Server #1    │ │ API #2    │ │  API Server #N    │
    │  (Express 5)      │ │ (Express) │ │  (Express 5)      │
    └─────────┬─────────┘ └─────┬─────┘ └─────────┬─────────┘
              │                 │                 │
              └─────────────────┼─────────────────┘
                                │
                    ┌───────────┴───────────┐
                    │   SQLite 数据卷        │
                    │   (绑定挂载 / 持久化)  │
                    │   - WAL 模式           │
                    │   - SQLCipher 加密     │
                    └───────────────────────┘

    注：单实例部署使用 SQLite，多实例场景需升级为 PostgreSQL / Turso。
```

### Docker Compose 服务编排

```
services:
  nginx:        # 反向代理 + 静态资源
  api:          # Express 应用 (可横向扩展)
  backup:       # 定时备份服务 (Cron + rclone 同步至 S3)
  watchtower:   # 自动更新容器镜像
```

---

## 4. 安全架构

### 4.1 零知识设计原则

```
┌─────────────────────────────────────────────────────────────────┐
│                      核 心 安 全 原 则                           │
│                                                                  │
│  1. 所有加解密操作仅在客户端执行                                 │
│  2. 服务器永不接触明文密码、私钥或明文密钥                       │
│  3. 主密码 (Master Password) 永不在网络上传输                   │
│  4. 使用基于密码的密钥派生 (PBKDF) 生成加密密钥                  │
│  5. 服务器仅存储密文和认证所需的最小信息                         │
│  6. 即使服务器完全被攻破，攻击者也无法解密用户数据               │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### 4.2 加密流程

```
用户输入主密码
      │
      ▼
┌─────────────────────────────────────────────┐
│  步骤 1：密钥派生 (Key Derivation)          │
│                                             │
│  Master Password + Email (Salt)             │
│         │                                   │
│         ▼                                   │
│  ┌──────────┐    ┌─────────────┐           │
│  │  argon2id │───▶│ Master Key  │ (256-bit)│
│  └──────────┘    └──────┬──────┘           │
│                         │                   │
│              ┌──────────┴──────────┐        │
│              ▼                     ▼        │
│     ┌──────────────┐    ┌──────────────┐   │
│     │ Encryption   │    │  Auth Key    │   │
│     │ Key (AES)    │    │ (HMAC/JWT)   │   │
│     └──────────────┘    └──────────────┘   │
└─────────────────────────────────────────────┘
      │
      ▼
┌─────────────────────────────────────────────┐
│  步骤 2：数据加密 (本地)                    │
│                                             │
│  Plaintext Password Entry                   │
│         │                                   │
│         ▼                                   │
│  ┌─────────────────┐                        │
│  │  AES-256-GCM    │ ◄── Encryption Key     │
│  │  + Random IV    │                        │
│  │  + Random Nonce │                        │
│  └────────┬────────┘                        │
│           │                                 │
│           ▼                                 │
│  ┌──────────────────────────────────┐       │
│  │  Ciphertext (Base64 Encoded)     │       │
│  │  + Authentication Tag (GCM)      │       │
│  │  + IV (prepended)                │       │
│  └────────┬─────────────────────────┘       │
└───────────┼─────────────────────────────────┘
            │
            ▼
┌─────────────────────────────────────────────┐
│  步骤 3：服务端存储                          │
│                                             │
│  服务端仅存储：                              │
│  - 加密后的密码条目 (Ciphertext)            │
│  - Password Hash (用于登录认证，argon2)     │
│  - 元数据 (创建时间、修改时间等)            │
│  - 公钥 (用于分享功能)                      │
│                                             │
│  服务端不知道：                              │
│  ✗ 主密码                                   │
│  ✗ 加密密钥                                 │
│  ✗ 任何密码明文                             │
└─────────────────────────────────────────────┘
```

### 4.3 密钥管理

| 密钥类型 | 生成方式 | 存储位置 | 用途 |
|---|---|---|---|
| Master Key | argon2id(主密码 + email) | 内存（会话期内） | 派生其他所有密钥 |
| Encryption Key | HKDF-Expand(Master Key, "enc") | 内存 | AES-256-GCM 加密 |
| Auth Key | HKDF-Expand(Master Key, "auth") | 内存 | JWT 签名 / 认证 |
| API Key | 服务端随机生成 | 数据库（哈希存储） | 第三方 API 访问 |
| Recovery Shares | Shamir SS 分片 | 用户保管 + 信任联系人 | 主密码恢复 |

### 4.4 安全头与防护

```
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
Content-Security-Policy: default-src 'self'; script-src 'self'
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
X-XSS-Protection: 0  (由 CSP 替代)
Referrer-Policy: no-referrer
Permissions-Policy: accelerometer=(), camera=(), microphone=()
```

---

## 5. 数据流图

### 5.1 用户注册流程

```
客户端 (Browser)                    服务端 (Express)                 数据库 (SQLite)
     │                                    │                              │
     │  1. 用户输入 Email + 主密码        │                              │
     │     (主密码永不离客户端)           │                              │
     │                                    │                              │
     │  2. 本地密钥派生:                  │                              │
     │     - Salt = Email                 │                              │
     │     - argon2id → Master Key        │                              │
     │     - HKDF → Auth Key + Enc Key    │                              │
     │                                    │                              │
     │  3. 生成客户端密钥对 (非对称)       │                              │
     │     - 用于未来的密码分享功能       │                              │
     │                                    │                              │
     │  4. POST /api/auth/register ──────▶│                              │
     │     Body: {                        │                              │
     │       email,                       │                              │
     │       password_hash,  ←─ argon2    │                              │
     │       public_key,                  │                              │
     │       encrypted_vault_key          │                              │
     │     }                              │                              │
     │                                    │  5. Zod 校验请求体           │
     │                                    │                              │
     │                                    │  6. 检查邮箱唯一性 ─────────▶│
     │                                    │                              │
     │                                    │  7. INSERT INTO users ──────▶│
     │                                    │     (email, password_hash,   │
     │                                    │      public_key,             │
     │                                    │      encrypted_vault_key)    │
     │                                    │                              │
     │                                    │  8. 创建默认 vault ─────────▶│
     │                                    │                              │
     │  ◀─────────────────────────────────│  9. 返回 JWT Token           │
     │  Body: { token, user: { id,        │                              │
     │           email, created_at } }    │                              │
     │                                    │                              │
     │ 10. 存储 token 到内存/安全存储      │                              │
     │     (httpOnly cookie 优先)         │                              │
```

### 5.2 密码加密与存储流程

```
┌─────────────────────────────────────────────────────────────────┐
│                        客 户 端                                  │
│                                                                  │
│  用户输入密码条目:                                               │
│    Title:  "GitHub"                                              │
│    URL:    "https://github.com"                                  │
│    Username: "user@example.com"                                  │
│    Password: "my-secret-p@ss"                                    │
│    Notes:   "2FA enabled"                                        │
│                                                                  │
│  Step A: 序列化条目                                              │
│    JSON: {"title":"GitHub","url":"...","username":"...",         │
│           "password":"...","notes":"...","createdAt":"..."}      │
│                                                                  │
│  Step B: 加密                                                    │
│    - 生成随机 IV (12 bytes)                                      │
│    - 生成随机 Nonce (12 bytes)                                   │
│    - AES-256-GCM 加密 (Encryption Key + IV + Nonce)              │
│    - 生成认证标签 (16 bytes, 自动附带)                            │
│    - 输出: IV || Nonce || Ciphertext || Auth Tag                 │
│    - Base64 编码                                                 │
│                                                                  │
│  Step C: 计算完整性校验                                          │
│    - HMAC-SHA512(Encryption Key, Ciphertext) → integrity_hash    │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                        服 务 端                                   │
│                                                                  │
│  Step D: 接收请求                                                │
│    POST /api/vault/entries                                       │
│    Headers: Authorization: Bearer <JWT>                          │
│    Body: {                                                       │
│      encrypted_data: "<Base64 Blob>",                            │
│      integrity_hash: "<HMAC-SHA512>",                            │
│      metadata: { category: "dev", favorite: false }              │
│    }                                                             │
│                                                                  │
│  Step E: 验证 JWT & 权限                                         │
│                                                                  │
│  Step F: 存储到数据库                                            │
│    INSERT INTO vault_entries (                                    │
│      user_id, encrypted_data, integrity_hash, metadata,          │
│      created_at, updated_at                                      │
│    )                                                             │
│                                                                  │
│  Step G: 返回成功                                                │
│    Response: { id: "uuid", created_at: "..." }                   │
│                                                                  │
│  注: 服务端看到的只是加密 blob，无任何明文信息                    │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### 5.3 密码解密与读取流程

```
客户端请求读取密码 (用户点击条目)
      │
      ▼
GET /api/vault/entries/:id ──────▶ 服务端从 DB 读取加密 blob
                                           │
                                           ▼
                                  返回 { encrypted_data, integrity_hash }
                                           │
      ◀────────────────────────────────────┘
      │
      ▼
┌─────────────────────────────────────────────┐
│  客户端解密:                                │
│                                             │
│  1. Base64 解码 encrypted_data             │
│  2. 分离: IV (12B) | Nonce (12B) |         │
│            Ciphertext | Auth Tag (16B)      │
│                                             │
│  3. 验证完整性:                              │
│     HMAC-SHA512(Enc Key, Ciphertext)        │
│     == integrity_hash ?  ✓                  │
│                         ✗ → 告警!数据被篡改 │
│                                             │
│  4. AES-256-GCM 解密:                       │
│     Decrypt(Enc Key, IV, Nonce,             │
│             Ciphertext, Auth Tag)           │
│     → Plaintext JSON                        │
│                                             │
│  5. JSON.parse → 密码条目对象               │
│  6. 渲染到 UI                               │
│                                             │
└─────────────────────────────────────────────┘
```

---

## 6. 技术选型理由

### 6.1 前端

| 选择 | 对比方案 | 选择理由 |
|---|---|---|
| **React 19** | Vue 3, Svelte 5, Solid | 加密密集型 UI 需要成熟的 Web Crypto API 生态；React 生态中 crypto 库最丰富 |
| **Material UI 6** | Ant Design, Radix UI, shadcn/ui | 企业级密码管理器需严肃的设计语言；MUI 无障碍评分最高 |
| **Zustand** | Redux Toolkit, Jotai, MobX | 加密状态需跨组件共享但无需复杂中间件；Zustand 的 `persist` middleware 天然支持 IndexedDB 持久化加密密钥缓存 |
| **Vite 6** | Webpack, Turbopack, esbuild | 密码管理器前端模块少，无需 Webpack 复杂配置；HMR 速度对开发体验关键 |
| **React Router v7** | TanStack Router, Next.js Pages | SPA 无 SSR 需求；v7 的 type-safe routes 与 TypeScript 无缝配合 |
| **Axios** | Fetch API, Ky, ofetch | Interceptor 机制是统一处理 401/令牌刷新的最优方案 |

### 6.2 后端

| 选择 | 对比方案 | 选择理由 |
|---|---|---|
| **Node.js 22** | Deno, Bun, Go, Rust | 团队全栈 JS/TS 能力复用；V8 引擎对 I/O 密集型场景（密码 CRUD）足够；LTS 支持至 2027 |
| **Express 5** | Fastify, Hono, Koa | 中间件生态最成熟（helmet, cors, rate-limit）；v5 原生 Promise 支持消除回调地狱 |
| **TypeScript 5** | JavaScript (Plain) | 前后端共享 DTO/校验 schema；类型安全杜绝数据泄露类 bug |
| **Drizzle ORM** | Prisma, Knex, TypeORM | 零运行时开销适合性能敏感场景；SQL-like API 对 SQLite 友好；Prisma 冷启动慢 3-5x |
| **better-sqlite3** | sql.js, bun:sqlite, PostgreSQL | 同步 API 消除 async 传染；单用户单文件数据库天然适合密码管理器；WAL 模式支持并发读；零配置零运维 |
| **Zod** | Joi, Yup, Valibot | 类型推导最强（`z.infer<typeof schema>`）；与 TypeScript 编译器深度集成；前端共享无额外包体积 |

### 6.3 安全技术

| 选择 | 对比方案 | 选择理由 |
|---|---|---|
| **argon2** | bcrypt, scrypt, PBKDF2 | 2015 密码哈希竞赛冠军；内存硬性 (memory-hard) 对抗 GPU；三种模式 (argon2id 最安全) |
| **AES-256-GCM** | ChaCha20-Poly1305, XSalsa20 | Web Crypto API 原生支持，无需额外库；硬件加速 (AES-NI) 在大多数设备可用；NIST FIPS 140-2 认证 |
| **Serpent（备选）** | Twofish, Camellia | 比 AES 更保守的设计轮数 (32 轮)；作为备选算法提供算法多样性，不依赖单一加密标准 |
| **secrets.js** | 自实现 SSS, HashiCorp Vault | 轻量无依赖；主密码恢复是低频操作，无需重型方案 |
| **HMAC-SHA512** | SHA-256, BLAKE3 | SHA-512 在 64 位平台上比 SHA-256 更快；512-bit 输出抗碰撞能力更强 |
| **jsonwebtoken** | PASETO, Branca, session | 生态最广；RS256 非对称签名使微服务可独立验证 token |

---

## 7. 系统约束与非功能需求

### 7.1 技术约束

| 约束 | 描述 |
|---|---|
| **零信任服务端** | 服务端在任何情况下不得具有解密用户数据的能力 |
| **客户端加解密** | 所有加密操作必须在客户端完成，使用 Web Crypto API 或 Node.js crypto |
| **无状态认证** | 使用 JWT，服务端不存储会话，天然支持水平扩展 |
| **单文件数据库** | SQLite 限制单机部署；多实例需额外同步方案（Turso/LiteFS） |
| **浏览器兼容** | 需支持 Chrome 90+, Firefox 90+, Safari 15+, Edge 90+ |
| **离线可用** | PWA 模式下核心功能（查看已缓存密码）需离线可用 |

### 7.2 非功能需求

#### 性能

| 指标 | 目标值 | 测量方法 |
|---|---|---|
| 首页加载 (FCP) | < 1.5s | Lighthouse / Playwright |
| 交互就绪 (TTI) | < 3s | Lighthouse |
| API 响应时间 (P95) | < 200ms | k6 / Artillery |
| 加密操作 (单条目) | < 50ms | Vitest benchmark |
| 密码库搜索 (1000 条目) | < 100ms | Vitest benchmark |

#### 安全

| 指标 | 目标值 |
|---|---|
| 主密码强度要求 | 最少 12 字符，含大小写+数字+特殊字符 |
| 会话超时 | 15 分钟无操作后锁定，可配置 |
| 剪贴板自动清除 | 30 秒后清除复制的密码 |
| 密码生成器熵值 | ≥ 128 bits |
| 加密算法强度 | 256-bit 对称密钥 |

#### 可用性

| 指标 | 目标值 |
|---|---|
| 系统可用性 | 99.9% (SaaS 模式) |
| 数据备份频率 | 每 6 小时增量，每日全量 |
| RPO (恢复点目标) | < 1 分钟 (WAL 模式) |
| RTO (恢复时间目标) | < 1 小时 |

#### 可维护性

| 指标 | 要求 |
|---|---|
| 代码覆盖率 | ≥ 85% (单元测试) |
| E2E 覆盖 | 核心流程全覆盖 |
| 文档 | API 文档 (OpenAPI 3.1)，架构文档，部署文档 |
| 日志 | 结构化 JSON 日志，不含敏感信息 |

---

## 8. 项目目录结构

```
Arcane/
├── apps/
│   ├── web/                    # React 前端 (Vite)
│   │   ├── src/
│   │   │   ├── components/     # UI 组件
│   │   │   ├── hooks/          # 自定义 Hooks
│   │   │   ├── lib/            # 工具库 (加密、API 客户端)
│   │   │   ├── pages/          # 页面组件
│   │   │   ├── stores/         # Zustand stores
│   │   │   ├── types/          # TypeScript 类型定义
│   │   │   └── i18n/           # 国际化资源
│   │   ├── public/
│   │   ├── index.html
│   │   ├── vite.config.ts
│   │   └── tsconfig.json
│   │
│   └── server/                 # Express 后端
│       ├── src/
│       │   ├── middleware/     # 中间件
│       │   ├── modules/        # 业务模块 (users, vault, crypto)
│       │   ├── db/             # Drizzle schema & migrations
│       │   ├── lib/            # 工具库
│       │   ├── types/          # 类型定义
│       │   └── app.ts          # Express 应用入口
│       ├── drizzle.config.ts
│       ├── tsconfig.json
│       └── vitest.config.ts
│
├── packages/
│   └── shared/                 # 前后端共享代码
│       ├── src/
│       │   ├── schemas/        # Zod 校验 schema
│       │   ├── types/          # 共享类型
│       │   └── constants/      # 常量
│       └── package.json
│
├── docker/
│   ├── Dockerfile.api
│   ├── Dockerfile.web
│   ├── nginx.conf
│   └── docker-compose.yml
│
├── docs/                       # 文档
│   ├── 01-architecture-tech-stack.md  (本文档)
│   ├── 02-api-specification.md
│   ├── 03-security-design.md
│   └── 04-deployment-guide.md
│
├── .github/
│   └── workflows/              # CI/CD 流水线
│       ├── ci.yml
│       └── deploy.yml
│
├── package.json                # Monorepo 根配置
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── eslint.config.js
├── prettier.config.js
└── vitest.workspace.ts
```

---

> **文档版本**: v1.0
> **最后更新**: 2026-06-09
> **维护者**: Arcane Team