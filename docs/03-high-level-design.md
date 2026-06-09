# Arcane 密码管理器 —— 概要设计说明书

---

## 文档修订记录

| 版本 | 日期 | 修订内容 | 作者 |
|------|------|----------|------|
| v1.0 | 2026-06-09 | 初稿 | Arcane Team |

---

## 1. 引言

### 1.1 编写目的

本文档为 Arcane 密码管理器项目的**概要设计说明书**，旨在：

- 明确系统的整体架构与模块划分；
- 定义各模块的核心功能、接口与依赖关系；
- 描述模块间的交互流程与协作方式；
- 为详细设计和编码实现提供技术依据。

本文档的预期读者包括：前端开发工程师、后端开发工程师、测试工程师、安全审计人员、项目管理人员。

### 1.2 范围

本文档覆盖 Arcane 密码管理器的**全栈 Web 应用系统**，包括：

- 前端 React 单页应用（SPA）
- 后端 Express RESTful API 服务
- SQLite 数据持久化层
- 5 层加密流水线核心
- 用户认证与 TOTP 2FA 体系

文档范围**不包含**：部署运维方案（见独立运维文档）、UI 视觉规范、客户端插件（Electron / 浏览器扩展）的具体实现。

### 1.3 术语定义

| 术语 | 说明 |
|------|------|
| **Master Password** | 用户设定的主密码，用于派生加密密钥，不出客户端，不存储服务端 |
| **KDF** | Key Derivation Function，密钥派生函数，本项目采用 Argon2id |
| **TOTP** | Time-based One-Time Password，基于时间的动态口令，用于双因素认证（2FA） |
| **Vault Item** | 密码库中的一条凭据记录，包含网站 URL、用户名、加密后的密码及标签等 |
| **零知识 (Zero-Knowledge)** | 服务端在任何时刻均不具备解密用户凭据密文的能力 |
| **5 层加密流水线** | Argon2id → AES-256-GCM → Serpent-256 → HMAC-SHA512 → Shamir SS 的多层加密策略 |
| **Shamir SS** | Shamir 秘密共享方案，将加密密钥拆分为 N 份分片，需至少 M 份方可还原 |
| **WAL** | Write-Ahead Logging，SQLite 的预写式日志模式，提升并发读写性能 |
| **Monorepo** | 单一代码仓库管理前端（/frontend）与后端（/backend）两个子项目 |

### 1.4 参考资料

- 《Arcane 架构与技术选型文档》(docs/01-architecture-tech-stack.md)
- 《Arcane 实现计划》(docs/superpowers/plans/2026-06-09-arcane-password-manager.md)
- GB/T 8567-2006 计算机软件文档编制规范

---

## 2. 系统概述

### 2.1 系统定位

Arcane 是一款**零知识架构**的全栈密码管理器，面向对数据隐私有高要求的个人用户。采用 5 层加密流水线确保即使服务端数据库完全泄露，攻击者也无法解密用户凭据。

### 2.2 整体架构描述

系统采用经典的**前后端分离**三层架构：

```
┌──────────────────────────────────────────────────────┐
│                   客户端层 (Client Layer)              │
│  React 19 SPA | Zustand 状态管理 | MUI 6 UI           │
│  本地加密: Argon2id→AES256GCM→Serpent256→HMAC        │
└────────────────────────┬─────────────────────────────┘
                         │ HTTPS + JWT Bearer Token
┌────────────────────────┼─────────────────────────────┐
│                   服务层 (Service Layer)               │
│  Express 5 API 服务器                                  │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────────┐  │
│  │Auth Module│ │Vault Mod │ │Encryption Module     │  │
│  │注册/登录  │ │CRUD      │ │Argon2id 验证/Shamir  │  │
│  │JWT / TOTP │ │搜索/标签  │ │SS 分片存储           │  │
│  └──────────┘ └──────────┘ └──────────────────────┘  │
│  ┌──────────┐ ┌──────────┐                           │
│  │Generator  │ │Settings  │                           │
│  │密码生成   │ │导出/导入 │                           │
│  │强度评估   │ │2FA 配置  │                           │
│  └──────────┘ └──────────┘                           │
└────────────────────────┬─────────────────────────────┘
                         │ Drizzle ORM
┌────────────────────────┼─────────────────────────────┐
│                   数据层 (Data Layer)                  │
│  SQLite (better-sqlite3) + WAL 模式                   │
│  用户表 | 密码项表 | 标签表 | 审计日志表 | KeyShard表 │
└──────────────────────────────────────────────────────┘
```

### 2.3 零知识原则

- 加密与解密均在**客户端**完成，密钥不出客户端；
- 服务端仅存储：密文、盐值 (Salt)、初始化向量 (IV)、HMAC 签名、Shamir 分片；
- JWT 仅用于身份认证，不承载加密密钥或明文数据；
- 服务端执行的 Argon2id 仅用于主密码的**登录验证**（对主密码哈希后与服务端存储哈希比对），与加密密钥派生是独立的两个过程。

### 2.4 技术栈总览

| 层 | 技术 | 版本 |
|----|------|------|
| 前端框架 | React | 19 |
| 语言 | TypeScript | 5 |
| UI 库 | Material UI (MUI) | 6 |
| 状态管理 | Zustand | latest |
| HTTP 客户端 | Axios | latest |
| 路由 | React Router | v7 |
| 构建工具 | Vite | 6 |
| 后端框架 | Express | 5 |
| ORM | Drizzle ORM | latest |
| 数据库 | SQLite (better-sqlite3) | latest |
| 密码哈希 | Argon2id | — |
| 对称加密 | AES-256-GCM | — |
| 二级加密 | Serpent-256 | — |
| 签名 | HMAC-SHA512 | — |
| 秘密共享 | Shamir Secret Sharing | — |
| TOTP | otplib | latest |
| 校验 | Zod | latest |

---

## 3. 模块设计

### 3.1 模块总览

系统共划分为五个核心模块：

| 模块编号 | 模块名称 | 英文标识 | 运行位置 |
|----------|----------|----------|----------|
| M1 | 用户认证模块 | auth | 前端 + 后端 |
| M2 | 密码保险库模块 | vault | 前端 + 后端 |
| M3 | 加密模块 | crypto | 前端为主，后端辅助 |
| M4 | 密码生成器模块 | generator | 前端 |
| M5 | 设置模块 | settings | 前端 + 后端 |

---

### 3.2 模块一：用户认证模块 (Auth Module)

#### 3.2.1 用途

负责用户身份的全生命周期管理，包括注册、登录、JWT 令牌管理、TOTP 双因素认证。

#### 3.2.2 核心功能

| 功能 | 描述 |
|------|------|
| 用户注册 | 接收邮箱 + 主密码，经 Argon2id 哈希后存储，返回 JWT |
| 用户登录 | 验证邮箱 + 主密码哈希，签发 JWT Access Token 与 Refresh Token |
| JWT 刷新 | Refresh Token 换取新的 Access Token |
| TOTP 启用 | 生成 TOTP 密钥，返回二维码 URI，用户扫码绑定 |
| TOTP 验证 | 登录时（若已启用 2FA）额外验证 TOTP 动态码 |
| TOTP 禁用 | 需验证当前 TOTP 码后关闭 2FA |
| 会话管理 | 支持主动登出，令牌失效处理 |

#### 3.2.3 接口定义（模块对外接口）

**后端 API 端点：**

| 方法 | 端点 | 认证 | 描述 |
|------|------|------|------|
| POST | /api/auth/register | 否 | 用户注册 |
| POST | /api/auth/login | 否 | 用户登录 |
| POST | /api/auth/refresh | 否（Refresh Token） | 刷新 Access Token |
| POST | /api/auth/logout | 是 | 登出 |
| GET | /api/auth/me | 是 | 获取当前用户信息 |

**内部服务接口（后端模块间）：**

```typescript
interface AuthService {
  register(email: string, passwordHash: string): Promise<User>;
  login(email: string, passwordHash: string): Promise<TokenPair>;
  refreshToken(refreshToken: string): Promise<TokenPair>;
  validateAccessToken(token: string): Promise<UserPayload>;
  revokeRefreshToken(userId: number): Promise<void>;
}
```

**提供给前端的类型定义（共享类型）：**

```typescript
interface LoginRequest {
  email: string;
  password: string;  // 明文传递，过 TLS 保护
}

interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}
```

#### 3.2.4 依赖关系

- **输入依赖**：无（独立模块，不依赖其他业务模块）
- **输出依赖**：
  - 为 M2 (Vault) 提供用户身份鉴权 (JWT middleware)
  - 为 M5 (Settings) 提供 2FA 配置能力
- **框架依赖**：Express 5 路由、Zod 校验中间件、jsonwebtoken 库、otplib 库

---

### 3.3 模块二：密码保险库模块 (Vault Module)

#### 3.3.1 用途

管理加密密码项的 CRUD、搜索、筛选与标签功能。该模块不直接处理加解密——加密由客户端完成，服务端仅持久化已加密数据。

#### 3.3.2 核心功能

| 功能 | 描述 |
|------|------|
| 创建密码项 | 接收已加密的凭据对象（含密文、IV、HMAC 等），写入数据库 |
| 读取密码项列表 | 分页返回用户的所有密码项，默认按最近修改排序 |
| 读取单个密码项 | 按 ID 返回完整的加密凭据对象 |
| 更新密码项 | 更新加密凭据（整体替换密文对象） |
| 删除密码项 | 软删除或硬删除指定密码项 |
| 搜索密码项 | 按站点名称、URL 关键词进行模糊匹配 |
| 标签筛选 | 按标签名称过滤密码项列表 |
| 标签管理 | 标签的 CRUD（标签仅存储未加密元数据，不含敏感信息） |

#### 3.3.3 接口定义

**后端 API 端点：**

| 方法 | 端点 | 认证 | 描述 |
|------|------|------|------|
| GET | /api/vault/items | 是 | 获取密码项列表（分页、搜索、标签筛选） |
| GET | /api/vault/items/:id | 是 | 获取单个密码项详情 |
| POST | /api/vault/items | 是 | 创建新密码项 |
| PUT | /api/vault/items/:id | 是 | 更新密码项 |
| DELETE | /api/vault/items/:id | 是 | 删除密码项 |
| GET | /api/vault/tags | 是 | 获取用户所有标签 |
| POST | /api/vault/tags | 是 | 创建标签 |
| DELETE | /api/vault/tags/:id | 是 | 删除标签 |

**查询参数约定：**

```
GET /api/vault/items?page=1&limit=20&search=google&tag=work
```

**内部服务接口：**

```typescript
interface VaultService {
  listItems(userId: number, query: VaultQuery): Promise<PaginatedResult<VaultItem>>;
  getItem(userId: number, itemId: number): Promise<VaultItem>;
  createItem(userId: number, data: CreateVaultItem): Promise<VaultItem>;
  updateItem(userId: number, itemId: number, data: UpdateVaultItem): Promise<VaultItem>;
  deleteItem(userId: number, itemId: number): Promise<void>;
  listTags(userId: number): Promise<Tag[]>;
  createTag(userId: number, name: string): Promise<Tag>;
  deleteTag(userId: number, tagId: number): Promise<void>;
}
```

#### 3.3.4 依赖关系

- **输入依赖**：
  - M1 (Auth) 提供的 JWT 鉴权中间件（`authenticateToken`）
  - M3 (Crypto) 客户端加密后的密文数据
- **输出依赖**：无（其他模块不直接消费 Vault 数据）
- **框架依赖**：Drizzle ORM、Zod 校验、Express 5 路由

---

### 3.4 模块三：加密模块 (Encryption Module)

#### 3.4.1 用途

实现 Arcane 核心的 **5 层加密流水线**，是系统的安全基石。加密/解密操作绝大部分在**客户端**执行；服务端仅负责 Argon2id 登录验证哈希计算与 Shamir SS 分片的存储管理。

#### 3.4.2 核心功能

| 功能 | 执行位置 | 描述 |
|------|----------|------|
| Argon2id 密钥派生 | 客户端 | 从 Master Password + 随机 Salt 派生 256-bit 加密密钥 |
| AES-256-GCM 加密/解密 | 客户端 | 使用派生密钥对明文凭据进行对称加密 |
| Serpent-256 加密/解密 | 客户端 | 使用第二个派生密钥对 AES 密文进行二层加密 |
| HMAC-SHA512 签名/验证 | 客户端 | 对二重密文进行完整性签名 |
| Shamir SS 分片生成 | 客户端 | 将组合密钥拆分为 5 份分片 (N=5, M=3) |
| Shamir SS 分片存储 | 服务端 | 安全存储用户的密钥分片 |
| Argon2id 登录验证 | 服务端 | 对主密码哈希值与数据库存储值进行比对 |
| 分片恢复验证 | 服务端 | 按需返回 M=3 份分片供客户端还原密钥 |

#### 3.4.3 5 层加密流水线详解

```
输入: 明文凭据 (Plaintext Password)
    │
    ▼
[第1层] Argon2id KDF
    ├─ 输入: MasterPassword + Salt (32 bytes, CSPRNG)
    ├─ 参数: memory=65536KB, iterations=3, parallelism=4
    ├─ 输出: DerivedKey (32 bytes)
    │
    ▼
[第2层] AES-256-GCM 加密
    ├─ 输入: Plaintext + DerivedKey + AES-IV (12 bytes, CSPRNG)
    ├─ 输出: AES-Ciphertext + AuthTag (16 bytes)
    │
    ▼
[第3层] Serpent-256 加密 (CBC 模式)
    ├─ 输入: AES-Ciphertext + SecondKey + Serpent-IV (16 bytes)
    ├─ 输出: Double-Ciphertext
    │
    ▼
[第4层] HMAC-SHA512 签名
    ├─ 输入: Double-Ciphertext + HMACKey
    ├─ 输出: Double-Ciphertext + HMAC Signature (64 bytes)
    │
    ▼
[第5层] Shamir 秘密共享 (保护加密密钥)
    ├─ 输入: 组合密钥 = DerivedKey || SecondKey || HMACKey
    ├─ 参数: N=5 (总分片数), M=3 (最小恢复数)
    ├─ 输出: 5 份密钥分片 (Shards)
    │
    ▼
存储至数据库:
┌──────────────────────────────────────────────────────────┐
│ EncryptedData | Salt | AES-IV | Serpent-IV | HMAC | ID   │
│ (BLOB)        | (32B)| (12B)  | (16B)      | (64B)|(INT) │
├──────────────────────────────────────────────────────────┤
│ 密钥分片表 (KeyShards): 每个用户存储 5 条分片记录        │
│ ShardID | ShardData (BLOB) | ShardIndex (0-4)            │
└──────────────────────────────────────────────────────────┘
```

#### 3.4.4 客户端加密服务接口

```typescript
interface ClientCryptoService {
  /** 从主密码派生 256-bit 加密密钥 */
  deriveKey(masterPassword: string, salt: Uint8Array): Promise<Uint8Array>;

  /** 生成随机盐值 */
  generateSalt(): Uint8Array;

  /** 5 层加密流水线全流程 */
  encrypt(plaintext: string, masterPassword: string): Promise<EncryptionResult>;

  /** 5 层解密流水线全流程 */
  decrypt(encryptedData: EncryptionResult, masterPassword: string): Promise<string>;

  /** 为登录验证生成主密码哈希（传至服务端） */
  hashForStorage(masterPassword: string): Promise<string>;

  /** 生成 Shamir 分片 */
  generateShards(compositeKey: Uint8Array): Shard[];

  /** 从分片恢复密钥 */
  recoverFromShards(shards: Shard[]): Uint8Array;
}

interface EncryptionResult {
  encryptedData: Uint8Array;  // 二重加密后的密文
  salt: Uint8Array;           // Argon2id 盐值
  aesIv: Uint8Array;          // AES IV
  serpentIv: Uint8Array;      // Serpent IV
  hmac: Uint8Array;           // HMAC 签名
}

interface Shard {
  index: number;
  data: Uint8Array;
}
```

#### 3.4.5 依赖关系

- **输入依赖**：无（基础加密模块）
- **输出依赖**：
  - M1 (Auth) 依赖其 Argon2id 服务端验证哈希
  - M2 (Vault) 依赖其客户端加密后的密文
  - M5 (Settings) 依赖其导出/导入时的加解密
- **外部库依赖**：
  - `argon2` / `hash-wasm`（Argon2id 实现）
  - `crypto`（Node.js/Web Crypto API，AES-256-GCM）
  - `serpent`（Serpent-256 实现）
  - `shamir-secret-sharing`（Shamir SS 实现）

---

### 3.5 模块四：密码生成器模块 (Generator Module)

#### 3.5.1 用途

为用户提供高强度随机密码生成与实时强度评估功能，完全在客户端运行。

#### 3.5.2 核心功能

| 功能 | 描述 |
|------|------|
| 随机密码生成 | 基于配置参数（长度、字符集）生成 CSPRNG 随机密码 |
| 可配置字符集 | 支持大写字母、小写字母、数字、特殊符号的组合选择 |
| 长度调节 | 支持 8 - 128 位密码长度 |
| 密码强度评估 | 基于熵值计算与规则检查，给出 0-100 分数与 5 级评级 |
| 一键复制 | 生成的密码一键复制到剪贴板 |
| 密码历史 | 当前会话中记录已生成的密码（可选，不持久化） |

#### 3.5.3 强度评估算法

- **基础熵值计算**：H = L × log₂(C)，L 为密码长度，C 为字符集大小
- **扣分规则**：
  - 包含常见模式（如 `123`，`password`）→ -20
  - 重复字符过多（同一字符出现超过 30%）→ -10
  - 未使用混合字符集 → -15
- **评级映射**：

| 分数 | 评级 | 描述 |
|------|------|------|
| 0-20 | 非常弱 | 极易被暴力破解 |
| 21-40 | 弱 | 可被字典攻击破解 |
| 41-60 | 一般 | 需改进 |
| 61-80 | 强 | 安全性良好 |
| 81-100 | 非常强 | 极难破解 |

#### 3.5.4 接口定义

```typescript
interface GeneratorConfig {
  length: number;              // 密码长度 (8-128)
  uppercase: boolean;          // 包含大写字母
  lowercase: boolean;          // 包含小写字母
  numbers: boolean;            // 包含数字
  symbols: boolean;            // 包含特殊字符
  excludeAmbiguous: boolean;   // 排除易混淆字符 (I, l, 1, 0, O)
}

interface GeneratorService {
  generate(config: GeneratorConfig): string;
  evaluateStrength(password: string): StrengthResult;
}

interface StrengthResult {
  score: number;               // 0-100
  level: StrengthLevel;        // 5 级评级
  entropy: number;             // 熵值 (bits)
  crackTimeDisplay: string;    // 估算破解时间 (人类可读)
  suggestions: string[];       // 改进建议
}

enum StrengthLevel {
  VeryWeak = 0,
  Weak = 1,
  Fair = 2,
  Strong = 3,
  VeryStrong = 4,
}
```

#### 3.5.5 依赖关系

- **输入依赖**：Web Crypto API (`crypto.getRandomValues`) 用于 CSPRNG
- **输出依赖**：无
- **框架依赖**：无（纯前端模块，零外部依赖）

---

### 3.6 模块五：设置模块 (Settings Module)

#### 3.6.1 用途

管理用户的系统级设置，包括双因素认证配置、加密数据导出/导入、账户信息管理。

#### 3.6.2 核心功能

| 功能 | 位置 | 描述 |
|------|------|------|
| 2FA 配置 | 后端 + 前端 | 启用/禁用 TOTP，与 M1 (Auth) 协同 |
| 导出密码库 | 后端 + 前端 | 导出加密后的密码库为 JSON/CSV 文件 |
| 导入密码库 | 后端 + 前端 | 从加密导出文件中批量导入密码项 |
| 修改主密码 | 前端 | 用旧主密码解密所有密码项，新主密码重新加密 |
| 账户删除 | 后端 | 永久删除用户账户及所有关联数据 |
| 剪贴板设置 | 前端 | 设置自动清除延迟时间 |

#### 3.6.3 导出/导入流程

**导出流程：**

```
用户点击导出 → 验证主密码 → 客户端解密所有密码项 → 
格式化(JSON) → 保存为本地文件
```

**导入流程：**

```
用户选择文件 → 解析文件内容 → 验证数据完整性(HMAC) → 
逐条客户端解密 → 用当前主密码重新加密 → 批量写入数据库
```

#### 3.6.4 接口定义

**后端 API 端点：**

| 方法 | 端点 | 认证 | TOTP | 描述 |
|------|------|------|------|------|
| POST | /api/settings/totp/enable | 是 | 否 | 生成 TOTP 密钥，返回二维码 URI |
| POST | /api/settings/totp/verify | 是 | 否 | 验证 TOTP 码以确认启用 |
| POST | /api/settings/totp/disable | 是 | 是 | 禁用 2FA |
| DELETE | /api/settings/account | 是 | 是 | 永久删除账户 |
| GET | /api/settings/profile | 是 | 否 | 获取用户设置信息 |

**内部服务接口：**

```typescript
interface SettingsService {
  enableTotp(userId: number): Promise<TotpSetupResult>;
  verifyTotp(userId: number, token: string): Promise<boolean>;
  disableTotp(userId: number): Promise<void>;
  deleteAccount(userId: number): Promise<void>;
}
```

#### 3.6.5 依赖关系

- **输入依赖**：
  - M1 (Auth) 提供的 JWT 鉴权与 TOTP 验证
  - M3 (Crypto) 提供的客户端加解密能力（用于导出/导入/改密）
- **输出依赖**：无
- **框架依赖**：Express 5、otplib、Zod

---

## 4. 模块交互设计

### 4.1 用户登录流程

```
客户端 (SPA)              服务端 (Express)           数据库 (SQLite)
     │                         │                        │
     │  POST /api/auth/login   │                        │
     │  {email, passwordHash}  │                        │
     │────────────────────────>│                        │
     │                         │ SELECT user WHERE email│
     │                         │───────────────────────>│
     │                         │<────── user row ───────│
     │                         │                        │
     │                         │ Argon2id.verify(hash)  │
     │                         │                        │
     │                         │ [若启用2FA]             │
     │  <── {requireTotp:true} │                        │
     │                         │                        │
     │  POST /api/auth/login   │                        │
     │  {email, pwHash, totp}  │                        │
     │────────────────────────>│                        │
     │                         │ otplib.verify(totp)    │
     │                         │                        │
     │                         │ 签发 JWT Access Token  │
     │                         │ 签发 Refresh Token     │
     │                         │                        │
     │  <── {accessToken,      │                        │
     │       refreshToken}     │                        │
     │                         │                        │
     │  存储 Token 至内存      │                        │
```

### 4.2 创建密码项流程

```
客户端 (SPA)              服务端 (Express)           数据库 (SQLite)
     │                         │                        │
     │  用户输入明文凭据        │                        │
     │                         │                        │
     │ [加密流水线执行]         │                        │
     │ Argon2id deriveKey      │                        │
     │ AES-256-GCM encrypt     │                        │
     │ Serpent-256 encrypt     │                        │
     │ HMAC-SHA512 sign        │                        │
     │ = EncryptionResult      │                        │
     │                         │                        │
     │ POST /api/vault/items   │                        │
     │ Authorization: Bearer   │                        │
     │ {                       │                        │
     │   siteName, siteUrl,    │                        │
     │   encryptedData, salt,  │                        │
     │   aesIv, serpentIv,     │                        │
     │   hmac, tagIds          │                        │
     │ }                       │                        │
     │────────────────────────>│                        │
     │                         │ JWT 鉴权               │
     │                         │ Zod 参数校验           │
     │                         │                        │
     │                         │ INSERT vault_items     │
     │                         │───────────────────────>│
     │                         │<── new_id ─────────────│
     │                         │                        │
     │  <── { id, createdAt }  │                        │
```

### 4.3 读取解密密码项流程

```
客户端 (SPA)              服务端 (Express)           数据库 (SQLite)
     │                         │                        │
     │ GET /api/vault/items/42 │                        │
     │ Authorization: Bearer   │                        │
     │────────────────────────>│                        │
     │                         │ JWT 鉴权               │
     │                         │ 验证所有权(user_id)    │
     │                         │                        │
     │                         │ SELECT vault_items     │
     │                         │───────────────────────>│
     │                         │<── encrypted row ──────│
     │                         │                        │
     │  <── { id, siteName,    │                        │
     │    encryptedData, salt, │                        │
     │    aesIv, serpentIv,    │                        │
     │    hmac, ... }          │                        │
     │                         │                        │
     │ [解密流水线执行]         │                        │
     │ HMAC.verify()           │                        │
     │ Serpent-256 decrypt     │                        │
     │ AES-256-GCM decrypt     │                        │
     │ = 明文凭据              │                        │
     │                         │                        │
     │  显示明文 (内存中)       │                        │
```

### 4.4 导出密码库流程

```
客户端 (SPA)              服务端 (Express)           数据库 (SQLite)
     │                         │                        │
     │  用户输入主密码验证      │                        │
     │                         │                        │
     │ GET /api/vault/items    │                        │
     │   ?page=1&limit=9999   │                        │
     │────────────────────────>│                        │
     │                         │ SELECT all vault_items │
     │                         │───────────────────────>│
     │                         │<── all encrypted rows ─│
     │  <── items[]            │                        │
     │                         │                        │
     │ 逐条解密每个 item        │                        │
     │                         │                        │
     │ 组装导出 JSON:          │                        │
     │ { version, createdAt,   │                        │
     │   items: [{siteName,   │                        │
     │     username, password, │                        │
     │     url, notes}] }     │                        │
     │                         │                        │
     │ 触发浏览器下载           │                        │
     │ (Blob + <a download>)   │                        │
```

### 4.5 TOTP 启用流程

```
客户端 (SPA)              服务端 (Express)           数据库 (SQLite)
     │                         │                        │
     │ POST /api/settings/     │                        │
     │   totp/enable           │                        │
     │────────────────────────>│                        │
     │                         │ 生成 TOTP Secret       │
     │                         │ 生成 otpauth:// URI     │
     │                         │ 保存 secret 至用户记录  │
     │                         │ 状态: pending           │
     │                         │─────────────>──────────│
     │  <── { secret,          │                        │
     │    qrCodeUri }          │                        │
     │                         │                        │
     │ 显示二维码/密钥         │                        │
     │ 用户扫码绑定             │                        │
     │                         │                        │
     │ POST /api/settings/     │                        │
     │   totp/verify           │                        │
     │   { token: "123456" }   │                        │
     │────────────────────────>│                        │
     │                         │ 验证 TOTP 码           │
     │                         │ 状态: enabled           │
     │                         │─────────────>──────────│
     │  <── { enabled: true }  │                        │
```

---

## 5. API 设计总览

### 5.1 RESTful API 约定

| 规则 | 说明 |
|------|------|
| 路径风格 | `/api/{module}/{resource}`，全小写，复数名词 |
| 请求格式 | `Content-Type: application/json` |
| 响应格式 | `{ success: boolean, data?: T, error?: { code, message } }` |
| 认证方式 | `Authorization: Bearer <JWT Access Token>` |
| 分页参数 | `?page=1&limit=20`，响应含 `{ items, total, page, totalPages }` |
| 排序参数 | `?sortBy=updatedAt&order=desc` |
| 错误码 | 语义化 HTTP 状态码 + 自定义 errorCode |
| 幂等性 | GET/PUT/DELETE 保证幂等；POST 非幂等 |

### 5.2 端点全景表

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                              API 端点全景                                     │
├──────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌─ 认证 (Auth) ───────────────────────────────────────────────────────────┐ │
│  │  POST   /api/auth/register         注册                                  │ │
│  │  POST   /api/auth/login            登录                                  │ │
│  │  POST   /api/auth/refresh          刷新令牌                              │ │
│  │  POST   /api/auth/logout           登出                                  │ │
│  │  GET    /api/auth/me               当前用户信息                          │ │
│  └─────────────────────────────────────────────────────────────────────────┘ │
│                                                                              │
│  ┌─ 密码库 (Vault) ────────────────────────────────────────────────────────┐ │
│  │  GET    /api/vault/items           列表（分页+搜索+筛选）                  │ │
│  │  GET    /api/vault/items/:id       详情                                  │ │
│  │  POST   /api/vault/items           创建                                  │ │
│  │  PUT    /api/vault/items/:id       更新                                  │ │
│  │  DELETE /api/vault/items/:id       删除                                  │ │
│  │  GET    /api/vault/tags            标签列表                              │ │
│  │  POST   /api/vault/tags            创建标签                              │ │
│  │  DELETE /api/vault/tags/:id        删除标签                              │ │
│  └─────────────────────────────────────────────────────────────────────────┘ │
│                                                                              │
│  ┌─ 设置 (Settings) ───────────────────────────────────────────────────────┐ │
│  │  POST   /api/settings/totp/enable  启用 2FA（生成密钥）                   │ │
│  │  POST   /api/settings/totp/verify  验证 2FA 码（确认启用）                │ │
│  │  POST   /api/settings/totp/disable 禁用 2FA                              │ │
│  │  DELETE /api/settings/account      删除账户                              │ │
│  │  GET    /api/settings/profile      用户设置信息                          │ │
│  └─────────────────────────────────────────────────────────────────────────┘ │
│                                                                              │
│  ┌─ 密钥分片 (KeyShards) ───────────────────────────────────────────────────┐ │
│  │  GET    /api/shards                获取用户的分片列表                     │ │
│  │  POST   /api/shards                上传密钥分片                          │ │
│  │  PATCH  /api/shards/recover        请求恢复分片（返回 M 份）               │ │
│  └─────────────────────────────────────────────────────────────────────────┘ │
│                                                                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 5.3 通用响应格式

**成功响应：**

```json
{
  "success": true,
  "data": {
    "id": 42,
    "siteName": "example.com",
    "createdAt": "2026-06-09T10:30:00Z"
  }
}
```

**分页响应：**

```json
{
  "success": true,
  "data": {
    "items": [ ... ],
    "total": 150,
    "page": 1,
    "totalPages": 8
  }
}
```

**错误响应：**

```json
{
  "success": false,
  "error": {
    "code": "AUTH_INVALID_CREDENTIALS",
    "message": "邮箱或密码不正确"
  }
}
```

### 5.4 错误码定义

| 错误码 | HTTP 状态 | 说明 |
|--------|-----------|------|
| AUTH_INVALID_CREDENTIALS | 401 | 邮箱或密码错误 |
| AUTH_TOKEN_EXPIRED | 401 | JWT 已过期 |
| AUTH_TOKEN_INVALID | 401 | JWT 无效 |
| AUTH_TOTP_REQUIRED | 401 | 需提供 2FA 验证码 |
| AUTH_TOTP_INVALID | 401 | 2FA 验证码错误 |
| AUTH_EMAIL_EXISTS | 409 | 邮箱已注册 |
| FORBIDDEN | 403 | 无权限访问该资源 |
| NOT_FOUND | 404 | 资源不存在 |
| VALIDATION_ERROR | 422 | 请求参数校验失败 |
| RATE_LIMITED | 429 | 请求过于频繁 |
| INTERNAL_ERROR | 500 | 服务器内部错误 |

---

## 6. 数据库概要设计

### 6.1 实体关系概览

```
┌──────────────┐       ┌──────────────────┐       ┌──────────────┐
│    users     │       │   vault_items    │       │     tags     │
├──────────────┤       ├──────────────────┤       ├──────────────┤
│ id (PK)      │──┐    │ id (PK)          │    ┌──│ id (PK)      │
│ email        │  │    │ user_id (FK)    ─┼─┐  │  │ user_id (FK)─┼──┐
│ password_hash│  │    │ site_name        │  │  │  │ name         │  │
│ totp_secret  │  │    │ site_url         │  │  │  │ created_at   │  │
│ totp_enabled │  │    │ encrypted_data   │  │  │  └──────────────┘  │
│ created_at   │  │    │ salt             │  │  │                   │
│ updated_at   │  │    │ aes_iv           │  │  │  ┌──────────────────┐
└──────────────┘  │    │ serpent_iv       │  │  │  │ item_tags (JCT)  │
                  │    │ hmac_signature   │  │  │  ├──────────────────┤
┌──────────────┐  │    │ username_hint    │  │  └──│ item_id (FK)    │
│  key_shards  │  │    │ notes            │  │     │ tag_id (FK)     │
├──────────────┤  │    │ created_at       │  │     └──────────────────┘
│ id (PK)      │  │    │ updated_at       │  │
│ user_id (FK)─┼──┘    │ deleted_at       │  │     ┌──────────────────┐
│ shard_index  │       └──────────────────┘  │     │   audit_logs     │
│ shard_data   │                              │     ├──────────────────┤
│ created_at   │                              │     │ id (PK)          │
└──────────────┘                              └─────│ user_id (FK)     │
                                                    │ action           │
                                                    │ resource_type    │
                                                    │ resource_id      │
                                                    │ ip_address       │
                                                    │ user_agent       │
                                                    │ created_at       │
                                                    └──────────────────┘
```

### 6.2 核心表结构

#### 6.2.1 users — 用户表

| 列名 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PK, AUTOINCREMENT | 用户唯一标识 |
| email | TEXT | UNIQUE, NOT NULL | 用户邮箱 |
| password_hash | TEXT | NOT NULL | Argon2id 哈希值 |
| totp_secret | TEXT | NULLABLE | TOTP 密钥（Base32） |
| totp_enabled | INTEGER | DEFAULT 0 | 2FA 是否已启用 (0/1) |
| created_at | TEXT | NOT NULL, DEFAULT CURRENT_TIMESTAMP | 注册时间 (ISO 8601) |
| updated_at | TEXT | NOT NULL, DEFAULT CURRENT_TIMESTAMP | 最后更新时间 |

#### 6.2.2 vault_items — 密码项表

| 列名 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PK, AUTOINCREMENT | 密码项唯一标识 |
| user_id | INTEGER | FK → users.id, NOT NULL | 所属用户 |
| site_name | TEXT | NOT NULL | 站点名称（明文，用于搜索） |
| site_url | TEXT | NOT NULL | 站点 URL（明文） |
| encrypted_data | BLOB | NOT NULL | 经过 AES + Serpent 加密的密文 |
| salt | BLOB | NOT NULL | Argon2id 随机盐 (32 bytes) |
| aes_iv | BLOB | NOT NULL | AES-256-GCM IV (12 bytes) |
| serpent_iv | BLOB | NOT NULL | Serpent-256 IV (16 bytes) |
| hmac_signature | BLOB | NOT NULL | HMAC-SHA512 签名 (64 bytes) |
| username_hint | TEXT | NULLABLE | 用户名提示（明文） |
| notes | TEXT | NULLABLE | 备注（明文，非敏感） |
| created_at | TEXT | NOT NULL, DEFAULT CURRENT_TIMESTAMP | 创建时间 |
| updated_at | TEXT | NOT NULL, DEFAULT CURRENT_TIMESTAMP | 最后修改时间 |
| deleted_at | TEXT | NULLABLE | 软删除时间（NULL=未删除） |

**索引：**

| 索引名 | 列 | 说明 |
|--------|-----|------|
| idx_vault_user_id | user_id | 按用户查询 |
| idx_vault_site_name | site_name | 站点名称模糊搜索 |
| idx_vault_updated_at | updated_at | 按更新时间排序 |
| idx_vault_deleted_at | deleted_at | 排除软删除项 |

#### 6.2.3 tags — 标签表

| 列名 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PK, AUTOINCREMENT | 标签唯一标识 |
| user_id | INTEGER | FK → users.id, NOT NULL | 所属用户 |
| name | TEXT | NOT NULL | 标签名称 |
| created_at | TEXT | NOT NULL | 创建时间 |

**约束：** `UNIQUE(user_id, name)`

#### 6.2.4 item_tags — 密码项-标签关联表 (Junction Table)

| 列名 | 类型 | 约束 | 说明 |
|------|------|------|------|
| item_id | INTEGER | FK → vault_items.id, NOT NULL | 密码项 ID |
| tag_id | INTEGER | FK → tags.id, NOT NULL | 标签 ID |

**约束：** `PRIMARY KEY (item_id, tag_id)`

#### 6.2.5 key_shards — 密钥分片表

| 列名 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PK, AUTOINCREMENT | 分片记录 ID |
| user_id | INTEGER | FK → users.id, NOT NULL | 所属用户 |
| shard_index | INTEGER | NOT NULL | 分片编号 (0-4, N=5) |
| shard_data | BLOB | NOT NULL | 分片数据 |
| created_at | TEXT | NOT NULL | 创建时间 |

**约束：** `UNIQUE(user_id, shard_index)`

#### 6.2.6 audit_logs — 审计日志表

| 列名 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INTEGER | PK, AUTOINCREMENT | 日志唯一标识 |
| user_id | INTEGER | FK → users.id, NOT NULL | 关联用户 |
| action | TEXT | NOT NULL | 动作类型 (CREATE/READ/UPDATE/DELETE/LOGIN/EXPORT) |
| resource_type | TEXT | NOT NULL | 资源类型 (vault_item/tag/settings/user) |
| resource_id | INTEGER | NULLABLE | 资源 ID |
| ip_address | TEXT | NOT NULL | 客户端 IP |
| user_agent | TEXT | NULLABLE | 客户端 User-Agent |
| created_at | TEXT | NOT NULL | 事件时间 |

**索引：** `idx_audit_user_id ON audit_logs(user_id)`，`idx_audit_created_at ON audit_logs(created_at)`

### 6.3 表关系汇总

| 关系 | 类型 | 说明 |
|------|------|------|
| users → vault_items | 1:N | 一个用户有多个密码项 |
| users → tags | 1:N | 一个用户有多个标签 |
| users → key_shards | 1:N | 一个用户有 5 个密钥分片 |
| users → audit_logs | 1:N | 一个用户有多条审计日志 |
| vault_items ↔ tags | N:M | 通过 item_tags 关联表实现 |

---

## 7. 安全设计概要

### 7.1 零知识架构

核心安全原则：**服务端在任意时刻均无法获取用户凭据的明文。**

实现措施：

1. **客户端加解密**：所有 AES-256-GCM 与 Serpent-256 加解密均在浏览器 Web Crypto API 中完成；服务端仅接收和存储 BLOB 密文；
2. **密钥派生在客户端**：Argon2id 密钥派生函数在客户端执行，派生密钥不出浏览器内存；
3. **服务端 Argon2id 仅用于登录**：服务端执行的 Argon2id 哈希仅用于登录验证，参数与加密用的派生参数不同，保证两条密钥路径完全隔离；
4. **Shamir SS 保护**：加密密钥的组合体通过 Shamir SS 拆分为 5 份分片，至少需 3 份方可还原。

### 7.2 传输安全

| 措施 | 说明 |
|------|------|
| TLS 1.3 | 所有网络通信强制 HTTPS |
| HSTS | HTTP Strict Transport Security 头 |
| JWT 签名 | RS256 非对称签名算法 |
| Token 有效期 | Access Token = 15min，Refresh Token = 7d |
| 请求体限制 | 最大 10 MB（防大载荷攻击） |

### 7.3 存储安全

| 措施 | 说明 |
|------|------|
| 主密码哈希 | Argon2id，memory=128MB，iterations=4 |
| 数据库文件加密 | SQLCipher 扩展，透明加密 |
| 敏感内存 | 前端解密后的明文凭据仅在内存中保留，页面关闭即清除 |
| 剪贴板安全 | 复制密码后按用户设置的延迟（默认 30s）自动清除 |

### 7.4 访问控制

- 所有 Vault/Shards/Settings API 经 JWT 中间件鉴权；
- 密码项读取/修改/删除前验证 `user_id` 所有权；
- TOTP 启用/禁用/删除账户等敏感操作需额外 TOTP 验证；
- 登录接口有速率限制（5 次/分钟/IP）。

### 7.5 攻击面防护

| 攻击类型 | 防护措施 |
|----------|----------|
| SQL 注入 | Drizzle ORM 参数化查询 |
| XSS | React 自动转义 + Content-Security-Policy 头 |
| CSRF | SPA + JWT Bearer Token 天然防御 |
| 暴力破解 | 登录速率限制 + Argon2id 高开销参数 |
| 时序攻击 | 密码比对使用常量时间比较函数 |

---

## 8. 错误处理策略

### 8.1 错误分类

系统错误分为三个层次：

| 层级 | 说明 | 示例 |
|------|------|------|
| **L1 - 校验错误** | 输入参数不合法 | 邮箱格式错误、密码长度不足、必填字段缺失 |
| **L2 - 业务错误** | 业务规则不满足 | 邮箱已注册、密码错误、TOTP 码无效 |
| **L3 - 系统错误** | 运行时异常 | 数据库连接失败、加密算法异常、内存不足 |

### 8.2 后端错误处理

```
请求进入
  ↓
中间件链执行 (Logger → Auth → Zod Validator → Handler)
  ↓
┌─ Zod 校验失败? ──→ 422 + { code: "VALIDATION_ERROR", details }
│
├─ 业务逻辑异常? ──→ 4xx + { code: "BUSINESS_ERROR_CODE" }
│
├─ 未捕获异常? ────→ 500 + { code: "INTERNAL_ERROR" }
│                    (不暴露堆栈信息给客户端)
└─ 正常返回 ──────→ 2xx + { success: true, data }
```

### 8.3 前端错误处理

- Axios 拦截器统一捕获 HTTP 错误；
- 401 状态码自动跳转登录页，清除本地状态；
- 网络异常显示全局 Snackbar 通知；
- 表单校验使用 Zod 与后端校验保持一致。

---

## 9. 日志与审计策略

### 9.1 日志级别

| 级别 | 用途 | 示例 |
|------|------|------|
| ERROR | 系统运行时错误 | 数据库连接失败、加密异常 |
| WARN | 需关注的异常事件 | 登录失败次数超过阈值、速率限制触发 |
| INFO | 业务操作记录 | 用户登录、密码项创建、导出操作 |
| DEBUG | 调试信息（开发环境） | 请求参数、SQL 语句 |

### 9.2 审计日志记录规则

| 操作 | 资源类型 | 记录内容 |
|------|----------|----------|
| 登录成功 | user | 用户 ID、IP、时间 |
| 登录失败 | user | 邮箱、IP、失败原因、时间 |
| 注册 | user | 邮箱、IP、时间 |
| 创建密码项 | vault_item | 项 ID、IP、时间 |
| 读取密码项详情 | vault_item | 项 ID、IP、时间 |
| 更新密码项 | vault_item | 项 ID、IP、时间 |
| 删除密码项 | vault_item | 项 ID、IP、时间 |
| 导出密码库 | vault | 项数量、IP、时间 |
| 导入密码库 | vault | 项数量、IP、时间 |
| 2FA 启用/禁用 | settings | IP、时间 |
| 删除账户 | user | 用户 ID、IP、时间 |

### 9.3 日志存储

- 审计日志写入 `audit_logs` 表，与业务数据同库存储；
- 系统运行日志（ERROR/WARN/INFO/DEBUG）输出到 stdout，由宿主环境（Docker/PM2）收集；
- 日志中**禁止**记录明文凭据、完整密钥、密码哈希值、Token 值。

---

## 附录 A：模块依赖拓扑图

```
                    ┌──────────────┐
                    │  M3 - Crypto │ (基础模块)
                    └──────┬───────┘
                           │ 加解密接口
              ┌────────────┼────────────┐
              ▼            ▼            ▼
     ┌──────────────┐ ┌──────────┐ ┌──────────┐
     │  M1 - Auth   │ │M2 - Vault│ │M5-Settings│
     └──────┬───────┘ └────┬─────┘ └────┬─────┘
            │ JWT 鉴权     │            │
            └──────────────┼────────────┘
                           │ 授权依赖
                    ┌──────┴───────┐
                    │ M4 -Generator│ (独立模块)
                    └──────────────┘
```

---

## 附录 B：文件目录结构（规划）

```
arcane/
├── frontend/                    # React 19 SPA
│   ├── src/
│   │   ├── components/          # 公共 UI 组件
│   │   ├── pages/               # 页面组件
│   │   │   ├── Auth/            # 登录/注册
│   │   │   ├── Vault/           # 密码库主页面
│   │   │   └── Settings/        # 设置页面
│   │   ├── services/            # 业务逻辑服务
│   │   │   ├── crypto.service.ts       # 加密流水线
│   │   │   ├── generator.service.ts    # 密码生成器
│   │   │   └── vault.service.ts        # 密码库 CRUD
│   │   ├── stores/              # Zustand 状态管理
│   │   ├── hooks/               # 自定义 Hooks
│   │   ├── types/               # TypeScript 类型定义
│   │   ├── utils/               # 工具函数
│   │   └── api/                 # Axios 实例与拦截器
│   ├── public/
│   ├── index.html
│   ├── vite.config.ts
│   └── package.json
│
├── backend/                     # Express 5 API
│   ├── src/
│   │   ├── routes/              # 路由定义
│   │   ├── controllers/         # 请求处理器
│   │   ├── services/            # 业务逻辑层
│   │   ├── middleware/          # 中间件
│   │   ├── db/                  # Drizzle ORM Schema & Migration
│   │   │   ├── schema/          # 表定义
│   │   │   └── migrations/      # 迁移文件
│   │   ├── types/               # 共享类型
│   │   └── utils/               # 工具函数
│   ├── data/                    # SQLite 数据库文件目录
│   ├── tsconfig.json
│   └── package.json
│
├── shared/                      # 前后端共享类型
│   └── types/
│       ├── api.ts               # API 请求/响应类型
│       ├── crypto.ts            # 加密相关类型
│       └── models.ts            # 数据模型类型
│
├── docs/                        # 项目文档
│   ├── 01-architecture-tech-stack.md
│   ├── 03-high-level-design.md  # 本文档
│   └── ...
│
├── .gitignore
└── README.md
```

---

*文档结束*