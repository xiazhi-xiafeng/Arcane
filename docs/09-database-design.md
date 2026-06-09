# Arcane 密码管理器 —— 数据库设计文档

**版本**: 1.0
**日期**: 2026-06-09
**状态**: 草稿

---

## 目录

1. [数据库选型](#1-数据库选型)
2. [ER 图](#2-er-图)
3. [表结构定义](#3-表结构定义)
   - [3.1 users 表](#31-users-表)
   - [3.2 vault_items 表](#32-vault_items-表)
   - [3.3 audit_logs 表](#33-audit_logs-表)
   - [3.4 refresh_tokens 表](#34-refresh_tokens-表)
4. [索引设计](#4-索引设计)
5. [零知识架构说明](#5-零知识架构说明)
6. [迁移策略](#6-迁移策略)
7. [备份策略](#7-备份策略)
8. [性能考量](#8-性能考量)

---

## 1. 数据库选型

| 项目 | 选型 |
|------|------|
| **数据库引擎** | SQLite（通过 `better-sqlite3` 驱动） |
| **ORM 层** | Drizzle ORM（类型安全、零运行时、SQL-like API） |
| **文件加密** | SQLCipher 扩展（数据库文件级加密） |
| **写入模式** | WAL（Write-Ahead Logging）模式 |
| **部署形态** | 单文件数据库，与 API 服务同机部署 |

### 选型理由

- **零运维**: SQLite 无需独立数据库进程，单文件即数据库，与密码管理器的单用户/小团队定位完美契合。
- **同步 API**: `better-sqlite3` 提供同步 API，消除 `async/await` 传染，代码更简洁直观。
- **Drizzle ORM**: 类型安全的 schema 定义，编译期即可发现字段拼写错误；SQL-like 查询语法学习成本低；生成的迁移文件可审计、可版本控制。
- **WAL 模式**: 读写不互斥，支持并发读取，显著提升多请求场景下的吞吐。
- **SQLCipher**: 即使攻击者获取了数据库文件，无加密密钥也无法读取任何数据，提供最后一道防线。

---

## 2. ER 图

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│                              Arcane Database ER Diagram                           │
│                                                                                   │
│  ┌─────────────────────────────┐                                                  │
│  │           users             │                                                  │
│  ├─────────────────────────────┤                                                  │
│  │ PK │ id            TEXT     │◄──────────────────────────────────────────┐      │
│  │    │ master_password_hash   │                                           │      │
│  │    │ master_password_salt   │                                           │      │
│  │    │ password_hint          │                                           │      │
│  │    │ two_factor_secret      │                                           │      │
│  │    │ two_factor_enabled     │                                           │      │
│  │    │ two_factor_backup_codes│                                           │      │
│  │    │ shamir_shards          │                                           │      │
│  │    │ shamir_threshold       │                                           │      │
│  │    │ created_at             │                                           │      │
│  │    │ updated_at             │                                           │      │
│  │    │ last_login_at          │                                           │      │
│  └──────────┬──────────────────┘                                           │      │
│             │                                                                │      │
│             │ 1                                                             │      │
│             │                                                               │      │
│             │                                                                │      │
│             ├──────────────────────────────┐                                │      │
│             │                              │                                │      │
│             │ *                            │ 1                              │      │
│             │                              │                                │      │
│  ┌──────────▼──────────────────┐  ┌────────▼──────────────────────────┐    │      │
│  │        vault_items          │  │          audit_logs               │    │      │
│  ├─────────────────────────────┤  ├───────────────────────────────────┤    │      │
│  │ PK │ id            TEXT     │  │ PK │ id                 TEXT      │    │      │
│  │ FK │ user_id       TEXT     │──┤ FK │ user_id            TEXT      │    │      │
│  │    │ title         TEXT     │  │    │ action             TEXT      │    │      │
│  │    │ username      TEXT     │  │    │ resource_type      TEXT      │    │      │
│  │    │ password      TEXT     │  │    │ resource_id        TEXT      │    │      │
│  │    │ url           TEXT     │  │    │ ip_address         TEXT      │    │      │
│  │    │ notes         TEXT     │  │    │ user_agent         TEXT      │    │      │
│  │    │ tags          TEXT     │  │    │ created_at         TEXT      │    │      │
│  │    │ encryption_version     │  └───────────────────────────────────┘    │      │
│  │    │ salt          TEXT     │                                           │      │
│  │    │ aes_iv        TEXT     │                                           │      │
│  │    │ aes_auth_tag  TEXT     │                                           │      │
│  │    │ serpent_iv    TEXT     │                                           │      │
│  │    │ hmac_signature TEXT    │                                           │      │
│  │    │ created_at    TEXT     │                                           │      │
│  │    │ updated_at    TEXT     │                                           │      │
│  │    │ deleted_at    TEXT     │                                           │      │
│  └─────────────────────────────┘                                           │      │
│                                                                            │      │
│             ┌──────────────────────────────┐                               │      │
│             │                           1  │                               │      │
│  ┌──────────▼──────────────────────────┐   │                               │      │
│  │         refresh_tokens              │   │                               │      │
│  ├─────────────────────────────────────┤   │                               │      │
│  │ PK │ id                  TEXT       │   │                               │      │
│  │ FK │ user_id             TEXT       │───┘                               │      │
│  │    │ token_hash          TEXT       │                                   │      │
│  │    │ expires_at          TEXT       │                                   │      │
│  │    │ created_at          TEXT       │                                   │      │
│  │    │ revoked_at          TEXT       │                                   │      │
│  └─────────────────────────────────────┘                                   │      │
│                                                                            │      │
│  关系说明：                                                                 │      │
│  ─────────                                                                 │      │
│  users ──< vault_items    : 一个用户拥有多条密码保险库条目（1:N）           │      │
│  users ──< audit_logs     : 一个用户拥有多条审计日志（1:N）                 │      │
│  users ──< refresh_tokens : 一个用户拥有多条刷新令牌（1:N）                 │      │
│                                                                            │      │
│  PK = Primary Key    FK = Foreign Key                                     │      │
└──────────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. 表结构定义

### 3.1 users 表

用户主表，存储账户认证信息、加密分片及双因素认证配置。

#### Drizzle Schema

```typescript
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  // 主键
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),

  // 主密码认证
  masterPasswordHash: text('master_password_hash').notNull(),   // Argon2id 哈希（base64）
  masterPasswordSalt: text('master_password_salt').notNull(),   // Argon2id 盐（base64）

  // 辅助功能
  passwordHint: text('password_hint'),                           // 密码提示（加密存储）
  
  // 双因素认证
  twoFactorSecret: text('two_factor_secret'),                    // TOTP 密钥（加密存储，base32 on client）
  twoFactorEnabled: integer('two_factor_enabled').default(0),    // 0 = 未启用, 1 = 已启用
  twoFactorBackupCodes: text('two_factor_backup_codes'),         // 备用恢复码（JSON 数组，加密存储）

  // Shamir 秘密共享
  shamirShards: text('shamir_shards').notNull(),                 // JSON 数组：5 个加密分片
  shamirThreshold: integer('shamir_threshold').default(3),       // 恢复所需最小分片数

  // 时间戳
  createdAt: text('created_at').notNull(),                        // ISO 8601
  updatedAt: text('updated_at').notNull(),                        // ISO 8601
  lastLoginAt: text('last_login_at'),                             // ISO 8601，可为空
});
```

#### 字段说明

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | TEXT | PK | UUID v4，用户唯一标识 |
| `master_password_hash` | TEXT | NOT NULL | 用户主密码的 Argon2id 哈希值，base64 编码。用于登录验证，服务端无法从此值反推出原始主密码。 |
| `master_password_salt` | TEXT | NOT NULL | Argon2id 派生使用的盐值（32 字节随机数），base64 编码。每个用户独立随机生成。 |
| `password_hint` | TEXT | NULLABLE | 用户设置的主密码提示。在客户端使用主密钥加密后存储，服务端看到的仅为密文。 |
| `two_factor_secret` | TEXT | NULLABLE | TOTP 共享密钥。原始值在客户端生成（base32 编码 20 字节），经加密后存储至此。未启用 2FA 时为 NULL。 |
| `two_factor_enabled` | INTEGER | DEFAULT 0 | 是否已启用双因素认证。0 = 未启用（默认），1 = 已启用。 |
| `two_factor_backup_codes` | TEXT | NULLABLE | 备用恢复码列表。JSON 字符串数组（如 `["xxxx-xxxx", ...]`），每个恢复码的哈希值。整列使用主密钥加密存储。 |
| `shamir_shards` | TEXT | NOT NULL | 5 个 Shamir 秘密共享分片的 JSON 数组。每个分片使用独立密钥加密。格式：`[{"x":1,"data":"<encrypted_base64>"}, ...]`。阈值默认为 3-of-5。 |
| `shamir_threshold` | INTEGER | DEFAULT 3 | Shamir 恢复所需的最少分片数。默认 3，即至少需要 5 个分片中的 3 个才能恢复密钥。 |
| `created_at` | TEXT | NOT NULL | 账户创建时间（ISO 8601 格式，如 `2026-06-09T12:00:00.000Z`） |
| `updated_at` | TEXT | NOT NULL | 账户信息最后更新时间 |
| `last_login_at` | TEXT | NULLABLE | 最近一次成功登录时间。首次注册时为 NULL。 |

#### Argon2id 参数（常量定义于应用层）

```
内存成本 (memoryCost):  65536 KB (64 MB)
迭代次数 (timeCost):    3
并行度  (parallelism):  4
输出长度 (hashLength):  32 bytes (256 bits)
盐长度   (saltLength):  32 bytes (256 bits)
```

> 参数选择理由：OWASP 推荐的最低配置为 m=46,080KB, t=1, p=1。本项目采用更高标准（m=64MB, t=3, p=4），在抵抗 GPU/ASIC 暴力破解与用户体验之间取得平衡。

#### Shamir 分片存储格式

`shamir_shards` 列存储的 JSON 结构：

```json
[
  {
    "x": 1,
    "data": "<AES-256-GCM 加密后的分片数据 (base64)>",
    "iv": "<base64>",
    "authTag": "<base64>"
  },
  {
    "x": 2,
    "data": "...",
    "iv": "...",
    "authTag": "..."
  }
  // ... 共 5 个分片 (x = 1..5)
]
```

每个分片在服务端加密后存储，恢复时至少需要 3 个（`shamir_threshold`）分片。

---

### 3.2 vault_items 表

密码保险库条目表，每个字段独立加密存储。服务端无法读取任何明文值。

#### Drizzle Schema

```typescript
export const vaultItems = sqliteTable('vault_items', {
  // 主键
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),

  // 外键关联
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),

  // 加密的数据字段（每个字段独立加密）
  title: text('title').notNull(),                                  // 标题（加密）
  username: text('username'),                                      // 用户名（加密，可为空）
  password: text('password').notNull(),                            // 密码（5 层加密）
  url: text('url'),                                                // URL（加密，可为空）
  notes: text('notes'),                                            // 备注（加密，可为空）
  tags: text('tags'),                                              // 标签（JSON 数组，加密）

  // 加密元数据
  encryptionVersion: integer('encryption_version').default(1),     // 加密格式版本号
  salt: text('salt').notNull(),                                    // Argon2id 盐（base64）
  aesIv: text('aes_iv').notNull(),                                 // AES-256-GCM IV（base64）
  aesAuthTag: text('aes_auth_tag').notNull(),                      // AES-256-GCM 认证标签（base64）
  serpentIv: text('serpent_iv').notNull(),                         // Serpent-256 IV（base64）
  hmacSignature: text('hmac_signature').notNull(),                 // HMAC-SHA512 签名（base64）

  // 时间戳
  createdAt: text('created_at').notNull(),                          // ISO 8601
  updatedAt: text('updated_at').notNull(),                          // ISO 8601
  deletedAt: text('deleted_at'),                                    // 软删除标记（ISO 8601，可为空）
});
```

#### 字段说明

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | TEXT | PK | UUID v4，条目唯一标识 |
| `user_id` | TEXT | FK → users(id), NOT NULL | 所属用户。级联删除：用户删除时自动清除其所有条目。 |
| `title` | TEXT | NOT NULL | 条目标题（如 "GitHub"、"邮箱"）。在客户端使用 AES-256-GCM 加密后存储。 |
| `username` | TEXT | NULLABLE | 关联用户名/邮箱。加密存储，可为空（如安全笔记类条目可能无用户名）。 |
| `password` | TEXT | NOT NULL | 密码明文经过完整 5 层加密流水线（Argon2id → AES-256-GCM → Serpent-256-CBC → HMAC-SHA512 → Shamir 分片）后的最终密文。 |
| `url` | TEXT | NULLABLE | 关联网址。加密存储。 |
| `notes` | TEXT | NULLABLE | 自由文本备注。加密存储。 |
| `tags` | TEXT | NULLABLE | 标签列表。JSON 字符串数组（如 `["work","dev"]`），整列加密存储。 |
| `encryption_version` | INTEGER | DEFAULT 1 | 加密格式版本号。用于支持未来的加密算法升级/迁移，旧版本数据在读取时自动迁移。 |
| `salt` | TEXT | NOT NULL | 密钥派生使用的 Argon2id 盐值（32 字节，base64 编码） |
| `aes_iv` | TEXT | NOT NULL | AES-256-GCM 加密使用的初始化向量（12 字节，base64 编码） |
| `aes_auth_tag` | TEXT | NOT NULL | AES-256-GCM 生成的认证标签（16 字节，base64 编码），用于验证密文完整性 |
| `serpent_iv` | TEXT | NOT NULL | Serpent-256-CBC 加密使用的初始化向量（16 字节，base64 编码） |
| `hmac_signature` | TEXT | NOT NULL | HMAC-SHA512 签名（64 字节，base64 编码），覆盖所有密文数据，用于完整性校验 |
| `created_at` | TEXT | NOT NULL | 创建时间（ISO 8601） |
| `updated_at` | TEXT | NOT NULL | 最后修改时间（ISO 8601） |
| `deleted_at` | TEXT | NULLABLE | 软删除时间戳。非 NULL 表示已被删除（进入回收站），NULL 表示正常状态。 |

#### 加密流程图

```
客户端明文数据
      │
      ▼
┌─────────────────────────────────────────────────────────────────┐
│  对于每个字段 (title, username, password, url, notes, tags):    │
│                                                                  │
│  1. Argon2id 派生 256-bit 密钥 K1（参数: m=64MB, t=3, p=4）     │
│  2. AES-256-GCM 加密 → 密文 + IV(12B) + AuthTag(16B)            │
│  3. Serpent-256-CBC 加密 → 双重密文 + IV(16B)                   │
│  4. HMAC-SHA512 签名 → 完整性保护签名(64B)                       │
│  5. Shamir 秘密共享 → 密钥材料拆分为 5 个分片                    │
│                                                                  │
│  加密元数据统一存储于对应列: salt, aes_iv, aes_auth_tag,         │
│  serpent_iv, hmac_signature                                      │
└─────────────────────────────────────────────────────────────────┘
      │
      ▼
  写入 vault_items 表（服务端仅见密文）
```

#### 软删除机制

- `deleted_at` 为 NULL：正常状态，用户可见。
- `deleted_at` 为非 NULL：已删除，进入回收站。30 天后由定时任务物理删除。
- 查询时默认过滤 `WHERE deleted_at IS NULL`。
- 回收站页面查询 `WHERE deleted_at IS NOT NULL`。

---

### 3.3 audit_logs 表

审计日志表，记录用户所有关键操作，用于安全审计与异常检测。

#### Drizzle Schema

```typescript
export const auditLogs = sqliteTable('audit_logs', {
  // 主键
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),

  // 外键关联
  userId: text('user_id')
    .notNull()
    .references(() => users.id),    // 注意：不使用 CASCADE，保留已删除用户的日志

  // 操作信息
  action: text('action').notNull(),           // 操作类型（枚举值）
  resourceType: text('resource_type'),        // 操作资源类型
  resourceId: text('resource_id'),            // 操作资源 ID

  // 客户端信息
  ipAddress: text('ip_address'),              // 请求来源 IP
  userAgent: text('user_agent'),              // User-Agent 字符串

  // 时间戳
  createdAt: text('created_at').notNull(),     // 操作发生时间（ISO 8601）
});
```

#### 字段说明

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | TEXT | PK | UUID v4 |
| `user_id` | TEXT | FK → users(id), NOT NULL | 执行操作的用户。**不使用 CASCADE 删除**：即使账户被删除，审计日志依然保留以满足合规要求。 |
| `action` | TEXT | NOT NULL | 操作类型枚举值，详见下方。 |
| `resource_type` | TEXT | NULLABLE | 操作目标资源类型：`VAULT_ITEM`（密码条目）、`USER`（用户账户）。非资源类操作（如 LOGIN）可为 NULL。 |
| `resource_id` | TEXT | NULLABLE | 操作目标资源的 UUID。非针对特定资源的操作可为 NULL。 |
| `ip_address` | TEXT | NULLABLE | 客户端 IP 地址。从请求头 `X-Forwarded-For` 或 `req.ip` 提取。 |
| `user_agent` | TEXT | NULLABLE | 客户端 User-Agent 字符串。用于识别设备和浏览器。 |
| `created_at` | TEXT | NOT NULL | 操作发生的精确时间戳（ISO 8601） |

#### action 枚举值

| 枚举值 | 说明 | resource_type |
|--------|------|---------------|
| `LOGIN` | 用户登录成功 | NULL |
| `LOGOUT` | 用户登出 | NULL |
| `CREATE_ITEM` | 创建密码条目 | `VAULT_ITEM` |
| `READ_ITEM` | 查看密码条目 | `VAULT_ITEM` |
| `UPDATE_ITEM` | 修改密码条目 | `VAULT_ITEM` |
| `DELETE_ITEM` | 删除密码条目（软删除） | `VAULT_ITEM` |
| `EXPORT` | 导出保险库 | NULL |
| `IMPORT` | 导入保险库 | NULL |
| `CHANGE_PASSWORD` | 修改主密码 | `USER` |
| `ENABLE_2FA` | 启用双因素认证 | `USER` |
| `DISABLE_2FA` | 禁用双因素认证 | `USER` |

> **重要**: 审计日志不记录任何明文密码、密钥或加密数据。仅记录操作元数据。

---

### 3.4 refresh_tokens 表

刷新令牌表，管理 JWT Refresh Token 的生命周期，支持令牌撤销与过期清理。

#### Drizzle Schema

```typescript
export const refreshTokens = sqliteTable('refresh_tokens', {
  // 主键
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),

  // 外键关联
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),

  // 令牌信息
  tokenHash: text('token_hash').notNull(),       // SHA-256 哈希后的令牌值
  expiresAt: text('expires_at').notNull(),        // 过期时间（ISO 8601）
  createdAt: text('created_at').notNull(),         // 创建时间（ISO 8601）
  revokedAt: text('revoked_at'),                   // 撤销时间（ISO 8601，可为空）
});
```

#### 字段说明

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | TEXT | PK | UUID v4 |
| `user_id` | TEXT | FK → users(id), NOT NULL | 所属用户。级联删除：用户删除时清除所有令牌。 |
| `token_hash` | TEXT | NOT NULL | Refresh Token 原文的 SHA-256 哈希值（hex 编码）。服务端永不存储原始令牌，仅存储哈希用于验证。 |
| `expires_at` | TEXT | NOT NULL | 令牌过期时间。默认 7 天有效期。 |
| `created_at` | TEXT | NOT NULL | 令牌签发时间 |
| `revoked_at` | TEXT | NULLABLE | 令牌被撤销的时间。非 NULL 表示此令牌已失效，不可用于刷新。 |

#### 令牌管理策略

```
┌─────────────────────────────────────────────────────────────┐
│  Refresh Token 生命周期                                      │
│                                                              │
│  签发 ──▶ 活跃 ──▶ [过期] 或 [撤销] ──▶ 失效               │
│                                                              │
│  撤销场景:                                                   │
│  - 用户主动登出 (撤销当前设备所有 token)                      │
│  - 用户修改密码 (撤销所有 token，强制重新登录)               │
│  - 检测到可疑活动 (管理员/自动化撤销)                        │
│                                                              │
│  清理策略:                                                   │
│  - 定时任务每日清理已过期或已撤销超过 30 天的记录             │
│  - 保留最近记录用于安全审计                                  │
└─────────────────────────────────────────────────────────────┘
```

---

## 4. 索引设计

### 4.1 索引定义

```sql
-- ============================================================
-- users 表索引
-- ============================================================

-- 无需额外索引：id 为主键自带唯一索引
-- 单用户场景下全表扫描成本极低（行数 = 用户总数，一般 < 1000）

-- ============================================================
-- vault_items 表索引
-- ============================================================

-- 索引 1: 按用户 + 软删除状态查询（最常用查询路径）
-- 用于: 获取某用户的所有正常条目列表
CREATE INDEX idx_vault_items_user_active
    ON vault_items(user_id, deleted_at);

-- 索引 2: 按用户 + 更新时间排序
-- 用于: "最近修改" 列表、同步检查
CREATE INDEX idx_vault_items_user_updated
    ON vault_items(user_id, updated_at DESC);

-- 索引 3: 软删除记录查询
-- 用于: 回收站页面、定时清理任务
CREATE INDEX idx_vault_items_deleted
    ON vault_items(deleted_at)
    WHERE deleted_at IS NOT NULL;

-- ============================================================
-- audit_logs 表索引
-- ============================================================

-- 索引 4: 按用户 + 时间排序（最常用审计查询）
-- 用于: 查看用户操作历史，按时间倒序
CREATE INDEX idx_audit_logs_user_time
    ON audit_logs(user_id, created_at DESC);

-- 索引 5: 按操作类型筛选
-- 用于: 安全审计 - 查找特定类型操作（如所有 EXPORT 操作）
CREATE INDEX idx_audit_logs_action
    ON audit_logs(action, created_at DESC);

-- 索引 6: 按资源追踪操作历史
-- 用于: 查看某个密码条目的完整操作链
CREATE INDEX idx_audit_logs_resource
    ON audit_logs(resource_type, resource_id);

-- ============================================================
-- refresh_tokens 表索引
-- ============================================================

-- 索引 7: 按用户查找活跃令牌
-- 用于: 登出时撤销用户所有令牌、密码修改时批量撤销
CREATE INDEX idx_refresh_tokens_user
    ON refresh_tokens(user_id, revoked_at);

-- 索引 8: 按令牌哈希查找（高频操作）
-- 用于: 刷新令牌时验证 token_hash
CREATE UNIQUE INDEX idx_refresh_tokens_hash
    ON refresh_tokens(token_hash);

-- 索引 9: 过期令牌清理
-- 用于: 定时任务查找已过期且未撤销的令牌
CREATE INDEX idx_refresh_tokens_expires
    ON refresh_tokens(expires_at)
    WHERE revoked_at IS NULL;
```

### 4.2 索引设计原理

| 索引 | 设计原理 |
|------|----------|
| `idx_vault_items_user_active` | 复合索引 (user_id, deleted_at)。大部分查询都针对特定用户且过滤软删除记录，此索引将 WHERE 条件直接映射。索引中 deleted_at 为 NULL 的记录排在最前，命中率最高。 |
| `idx_vault_items_user_updated` | 复合索引 (user_id, updated_at DESC)。覆盖"最近修改"排序场景，避免 filesort。 |
| `idx_vault_items_deleted` | 部分索引（Partial Index）。仅索引已删除的记录，体积极小，回收站查询几乎无开销。 |
| `idx_audit_logs_user_time` | 覆盖最常见的审计查询模式——按用户按时间倒序。复合索引使过滤 + 排序均走索引。 |
| `idx_audit_logs_action` | 按操作类型检索，用于安全审计场景（如列出所有导出操作）。 |
| `idx_audit_logs_resource` | 支持"此密码条目有哪些操作历史"类查询，用于安全追溯。 |
| `idx_refresh_tokens_user` | 批量撤销场景的主索引。revoked_at 为 NULL 即可快速定位活跃令牌。 |
| `idx_refresh_tokens_hash` | UNIQUE 索引确保同一令牌原文不会被重复签发。查找速度 O(log n)，支撑高频刷新请求。 |
| `idx_refresh_tokens_expires` | 部分索引，极小。定时清理任务秒级完成。 |

### 4.3 未建索引的字段说明

| 字段 | 原因 |
|------|------|
| `users.email` | 本项目 MVP 阶段不使用邮箱注册/登录，使用用户名。后续若加入邮箱，需补建唯一索引。 |
| `vault_items.title` | 标题为加密存储的密文（base64 随机字符串），无排序/搜索意义，建索引无益。 |
| `vault_items.tags` | 标签同样为加密密文。如需按标签筛选，应在客户端解密后过滤，或引入盲索引（Blind Index）机制。 |

---

## 5. 零知识架构说明

### 5.1 核心理念

```
┌─────────────────────────────────────────────────────────────────────┐
│                      零 知 识 原 则                                  │
│                                                                      │
│  数据库在任何时刻都无法读取以下内容：                                  │
│                                                                      │
│  ✗ 用户主密码 (Master Password)                                     │
│  ✗ 任何派生密钥 (AES Key, Serpent Key, HMAC Key)                    │
│  ✗ 密码条目标题、用户名、密码、URL、备注、标签的明文                  │
│  ✗ TOTP 共享密钥的明文                                              │
│  ✗ Shamir 秘密共享恢复出的密钥材料                                   │
│  ✗ 密码提示的明文                                                   │
│                                                                      │
│  数据库存储的全是加密后的密文 / 哈希 / 加密分片。                      │
│  即使数据库文件完全泄露，只要主密码不泄露，攻击者无法解密任何数据。    │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

### 5.2 数据在数据库中的实际面貌

以一条 `vault_items` 记录为例：

| 列 | 数据库中的值 | 是否可读 |
|----|-------------|----------|
| `id` | `"a1b2c3d4-..."` | ✓ UUID |
| `user_id` | `"e5f6a7b8-..."` | ✓ UUID |
| `title` | `"QkVTMjU2OkdDTTo..."` | ✗ AES-256-GCM 密文 (base64) |
| `username` | `"c2VycGVudDpDQkM6..."` | ✗ 密文 |
| `password` | `"NWxheWVyOmVuY3J5..."` | ✗ 5 层加密密文 |
| `url` | `"aG1hYzpzaGE1MTI6..."` | ✗ 密文 |
| `notes` | `"c2hhbWlyOnNzOnBv..."` | ✗ 密文 |
| `tags` | `"WyJ3b3JrIiwiZGV2Il0="` | ✗ 密文（JSON 数组被整体加密） |
| `aes_iv` | `"YWJjZGVmZ2hpams="` | ✓ 12 字节随机 IV（公开，不泄露信息） |
| `hmac_signature` | `"c2hhNTEyOmhtYWM6..."` | ✓ 签名值（公开，用于完整性校验） |

### 5.3 服务端角色

```
客户端 (Browser)                          服务端 (Express + SQLite)
─────────────────                        ─────────────────────────
                                          ┌─────────────────────┐
  明文 ──▶ 加密 ──▶ 密文 ──── HTTP ────▶ │                     │
                                          │  密文 ──▶ 直接存储  │
  ◀── 解密 ◀── 密文 ◀──── HTTP ◀────     │                     │
                                          │  服务端不做任何      │
  所有加解密操作                            加解密操作！         │
  仅发生在客户端                           仅做存储和路由        │
                                          └─────────────────────┘
```

服务端的职责仅限于：
1. 接收加密后的数据并写入数据库
2. 根据查询条件返回加密数据
3. 验证 JWT 身份令牌
4. 记录审计日志元数据

### 5.4 即使管理员也无法解密

```
┌───────────────────────────────────────────────────────────────────┐
│  攻击场景：数据库管理员（DBA）拥有完整的数据库访问权限              │
│                                                                   │
│  DBA 可以看到:                                                    │
│    ✓ 所有表的完整数据（均为密文/哈希）                             │
│    ✓ 用户 ID、操作时间戳                                          │
│    ✓ 加密元数据 (IV, salt, auth tag)                              │
│                                                                   │
│  DBA 无法做到:                                                    │
│    ✗ 解密任何 vault_items 的内容                                  │
│    ✗ 反推用户主密码（Argon2id 抗暴力破解）                        │
│    ✗ 从 Shamir 分片恢复密钥（分片本身已加密）                      │
│    ✗ 伪造 HMAC 签名（无 HMAC 密钥）                               │
│    ✗ 修改密文而不被检测（AES-GCM 认证加密 + HMAC 双重保护）       │
│                                                                   │
│  攻击者要想解密数据，必须同时获取:                                 │
│    1. 数据库文件 (SQLite)                                          │
│    2. SQLCipher 加密密钥                                           │
│    3. 用户的 5 个 Shamir 分片中的至少 3 个                         │
│    4. 用户的主密码                                                 │
│                                                                   │
│  同时满足四个条件的概率极低。                                       │
└───────────────────────────────────────────────────────────────────┘
```

---

## 6. 迁移策略

### 6.1 Drizzle ORM 迁移流程

Arcane 使用 Drizzle Kit 进行数据库迁移管理，所有迁移文件纳入 Git 版本控制。

```
Arcane/
├── apps/
│   └── server/
│       ├── src/
│       │   └── db/
│       │       ├── schema/              # Drizzle schema 定义
│       │       │   ├── users.ts
│       │       │   ├── vault-items.ts
│       │       │   ├── audit-logs.ts
│       │       │   └── refresh-tokens.ts
│       │       ├── index.ts             # 数据库连接 + 导出
│       │       └── migrate.ts           # 迁移执行入口
│       └── drizzle/
│           └── migrations/              # 自动生成的 SQL 迁移文件
│               ├── 0000_initial.sql
│               ├── 0001_add_password_hint.sql
│               └── meta/
│                   └── _journal.json    # 迁移日志
```

### 6.2 开发环境迁移

```bash
# 1. 修改 schema 文件后，生成迁移 SQL
pnpm --filter server drizzle-kit generate

# 2. 审查生成的 SQL 文件（人工检查）
#    drizzle/migrations/XXXX_changes.sql

# 3. 应用迁移到开发数据库
pnpm --filter server drizzle-kit migrate

# 4. 将迁移文件提交到 Git
git add apps/server/drizzle/migrations/
git commit -m "db: add password_hint column to users"
```

### 6.3 生产环境迁移

```typescript
// apps/server/src/db/migrate.ts
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { db } from './index';

// 应用启动时自动执行待处理的迁移
export async function runMigrations(): Promise<void> {
  // 注意: 生产环境建议先备份数据库
  console.log('[DB] Running pending migrations...');
  
  migrate(db, {
    migrationsFolder: './drizzle/migrations',
  });
  
  console.log('[DB] Migrations completed successfully.');
}
```

### 6.4 迁移安全原则

| 原则 | 说明 |
|------|------|
| **先备份后迁移** | 生产环境迁移前执行 `VACUUM INTO 'backup.db'` |
| **迁移前审查** | 所有生成的 SQL 文件需人工审查，确认无 `DROP TABLE` 等危险操作 |
| **事务保护** | Drizzle 默认在事务中执行迁移，任何步骤失败自动回滚 |
| **向前兼容** | 新列必须有 DEFAULT 值或允许 NULL，确保旧数据可读取 |
| **版本锁定** | `_journal.json` 记录已应用的迁移版本，防止重复执行 |
| **回滚预案** | 保留迁移前备份，出问题可快速恢复 |

### 6.5 加密版本迁移

当加密算法升级时（如从 AES-256-GCM 升级到 ChaCha20-Poly1305），使用 `encryption_version` 字段实现渐进式迁移：

```typescript
// 读取旧版本数据时自动重新加密
async function decryptWithMigration(item: VaultItem, masterKey: Buffer): Promise<Plaintext> {
  if (item.encryptionVersion === 1) {
    // 旧版格式解密
    const plaintext = decryptV1(item, masterKey);
    // 用新版格式重新加密并写回
    const reEncrypted = encryptV2(plaintext, masterKey);
    await updateItemEncryption(item.id, reEncrypted, 2);
    return plaintext;
  }
  if (item.encryptionVersion === 2) {
    return decryptV2(item, masterKey);
  }
  throw new Error(`Unsupported encryption version: ${item.encryptionVersion}`);
}
```

---

## 7. 备份策略

### 7.1 备份方案总览

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         备 份 体 系                                       │
│                                                                          │
│  ┌─────────────┐     ┌──────────────────┐     ┌──────────────────────┐  │
│  │ SQLite       │────▶│  本地文件备份    │────▶│  异地加密备份        │  │
│  │ .backup      │     │  (每 6 小时)     │     │  (S3 / R2 / WebDAV) │  │
│  └─────────────┘     └──────────────────┘     └──────────────────────┘  │
│                                                                          │
│  自动化备份任务 (Cron):                                                  │
│  ┌────────────────────────────────────────────────────────────────────┐ │
│  │ 0 */6 * * *  backup.sh  →  增量备份（WAL checkpoint + 文件复制）   │ │
│  │ 0  2 * * *  backup.sh --full --encrypt --upload  →  每日全量加密   │ │
│  └────────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────┘
```

### 7.2 SQLite 原生备份

```bash
#!/bin/bash
# backup.sh - Arcane 数据库备份脚本

DB_PATH="/data/arcane/arcane.db"
BACKUP_DIR="/data/arcane/backups"
TIMESTAMP=$(date -u +"%Y%m%dT%H%M%SZ")
BACKUP_FILE="${BACKUP_DIR}/arcane-${TIMESTAMP}.db"

# Step 1: WAL checkpoint（将 WAL 内容合并到主文件）
sqlite3 "${DB_PATH}" "PRAGMA wal_checkpoint(TRUNCATE);"

# Step 2: 使用 .backup 命令创建一致性副本
sqlite3 "${DB_PATH}" ".backup '${BACKUP_FILE}'"

# Step 3: 验证备份完整性
sqlite3 "${BACKUP_FILE}" "PRAGMA integrity_check;" > /dev/null 2>&1
if [ $? -ne 0 ]; then
  echo "ERROR: Backup integrity check failed!"
  rm -f "${BACKUP_FILE}"
  exit 1
fi

# Step 4: 清理 7 天前的旧备份
find "${BACKUP_DIR}" -name "arcane-*.db" -mtime +7 -delete

echo "Backup completed: ${BACKUP_FILE}"
```

### 7.3 加密异地备份

```bash
# 每日全量加密备份并上传至 S3 兼容存储
BACKUP_FILE="arcane-${TIMESTAMP}.db"

# 使用 AES-256-GCM 加密备份文件（使用独立备份密钥）
openssl enc -aes-256-gcm \
  -in "${BACKUP_FILE}" \
  -out "${BACKUP_FILE}.enc" \
  -pass file:/etc/arcane/backup.key

# 上传至远程存储
aws s3 cp "${BACKUP_FILE}.enc" "s3://arcane-backups/daily/${BACKUP_FILE}.enc" \
  --storage-class STANDARD_IA \
  --sse AES256                                # 服务端二次加密

# 清理本地加密副本
shred -u "${BACKUP_FILE}.enc"
```

### 7.4 备份数据安全

| 层次 | 保护措施 |
|------|----------|
| **数据库文件** | SQLCipher 加密，即使备份文件泄露也无法读取 |
| **备份文件** | 使用独立备份密钥 AES-256-GCM 二次加密 |
| **传输过程** | TLS 1.3 加密传输（HTTPS/S3 API） |
| **远程存储** | S3 服务端加密（SSE-AES256），存储桶启用 MFA Delete |
| **备份密钥** | 独立于数据库密钥，使用环境变量注入，不写入配置文件 |

### 7.5 恢复流程

```bash
# 1. 下载加密备份
aws s3 cp "s3://arcane-backups/daily/arcane-20260609T020000Z.db.enc" ./

# 2. 解密备份文件
openssl enc -d -aes-256-gcm \
  -in "arcane-20260609T020000Z.db.enc" \
  -out "arcane-restored.db" \
  -pass file:/etc/arcane/backup.key

# 3. 完整性校验
sqlite3 "arcane-restored.db" "PRAGMA integrity_check;"

# 4. 替换当前数据库（需先停止服务）
systemctl stop arcane-api
cp "arcane-restored.db" "/data/arcane/arcane.db"
systemctl start arcane-api

# 5. 验证服务可用
curl -f http://localhost:3000/api/health
```

---

## 8. 性能考量

### 8.1 WAL 模式配置

```sql
-- 启用 WAL 模式（应用启动时执行）
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;       -- WAL 模式下 NORMAL 足够安全
PRAGMA foreign_keys = ON;          -- 强制外键约束
PRAGMA busy_timeout = 5000;        -- 忙等待 5 秒而非立即失败

-- 缓存与内存
PRAGMA cache_size = -64000;        -- 64MB 页面缓存
PRAGMA mmap_size = 268435456;      -- 256MB 内存映射
PRAGMA temp_store = MEMORY;        -- 临时表存储在内存中
```

### 8.2 查询优化建议

| 场景 | 优化策略 |
|------|----------|
| **获取用户密码列表** | 索引 `idx_vault_items_user_active` 覆盖过滤条件；仅 SELECT 必要的列（不加密文大字段）；使用 LIMIT/OFFSET 分页。 |
| **搜索条目** | 密文不可搜索，需要在客户端维护本地解密缓存（IndexedDB），在客户端执行搜索。 |
| **审计日志查询** | 使用 `idx_audit_logs_user_time` 索引，限制时间范围减少扫描量。 |
| **令牌刷新** | `idx_refresh_tokens_hash` 唯一索引使查找为 O(log n)；定期清理过期记录减小索引体积。 |
| **批量撤销令牌** | `idx_refresh_tokens_user` 复合索引直接定位用户在用的活跃令牌。 |

### 8.3 读写性能预估

```
典型单用户场景 (1000 条密码、每天 50 次操作):

┌────────────────────────┬────────────────┬──────────────────┐
│  操作                  │  预估耗时       │  主要开销         │
├────────────────────────┼────────────────┼──────────────────┤
│  用户登录验证          │  < 5 ms        │  Argon2id (客户端) │
│  获取密码列表 (20 条)  │  < 2 ms        │  索引查找         │
│  读取单个密码          │  < 1 ms        │  主键查找         │
│  创建密码条目          │  < 3 ms        │  写入 + WAL       │
│  更新密码条目          │  < 3 ms        │  写入 + WAL       │
│  审计日志插入          │  < 1 ms        │  追加写入         │
│  令牌刷新              │  < 1 ms        │  唯一索引查找     │
│  回收站查询            │  < 2 ms        │  部分索引         │
└────────────────────────┴────────────────┴──────────────────┘

瓶颈实际在客户端加密操作（Argon2id ~200ms），数据库操作相比可忽略不计。
```

### 8.4 数据增长预估

```
年度数据量估算 (按活跃用户每人 200 条密码、日均 10 次操作):

┌─────────────────────────┬───────────────────────────────────┐
│  表                     │  年数据增量 (单用户)               │
├─────────────────────────┼───────────────────────────────────┤
│  users                  │  1 行 (~2 KB)                      │
│  vault_items            │  200 行 (~400 KB，含密文)          │
│  audit_logs             │  3,650 行 (~300 KB)                │
│  refresh_tokens         │  365 行 (~40 KB)                   │
├─────────────────────────┼───────────────────────────────────┤
│  合计 (单用户)          │  ~750 KB / 年                      │
│  合计 (1000 用户)       │  ~750 MB / 年                      │
└─────────────────────────┴───────────────────────────────────┘

SQLite 单文件数据库理论上限为 281 TB，完全可满足需求。
```

### 8.5 维护任务

```typescript
// 建议的定时维护任务
const maintenanceTasks = {
  // 每日: 清理过期令牌
  cleanExpiredTokens: {
    schedule: '0 3 * * *',  // 每天凌晨 3:00
    query: `DELETE FROM refresh_tokens 
            WHERE (expires_at < datetime('now') OR revoked_at IS NOT NULL)
            AND created_at < datetime('now', '-30 days')`,
  },

  // 每日: 物理删除超过回收期的条目
  cleanTrashItems: {
    schedule: '0 4 * * *',  // 每天凌晨 4:00
    query: `DELETE FROM vault_items 
            WHERE deleted_at IS NOT NULL 
            AND deleted_at < datetime('now', '-30 days')`,
  },

  // 每周: 数据库优化
  vacuumDatabase: {
    schedule: '0 2 * * 0',  // 每周日凌晨 2:00
    query: 'VACUUM',
  },

  // 每周: 重建索引
  reindexDatabase: {
    schedule: '0 2 * * 0',  // 与 VACUUM 同时执行
    query: 'REINDEX',
  },

  // 每月: 归档旧审计日志
  archiveAuditLogs: {
    schedule: '0 5 1 * *',  // 每月 1 号凌晨 5:00
    // 将 6 个月前的日志导出为压缩归档，从主表删除
  },
};
```

### 8.6 并发控制

SQLite 的 WAL 模式约束与应对：

| 约束 | 应对策略 |
|------|----------|
| **单写入者** | 所有写操作（INSERT/UPDATE/DELETE）排队执行。密码管理器写操作不频繁（用户手动操作），单写入者不是瓶颈。 |
| **多读取者** | WAL 模式下读写不互斥，允许多个读操作并发。 |
| **写饥饿** | 使用 `PRAGMA busy_timeout = 5000` 设置忙等待，而非立即返回 `SQLITE_BUSY`。 |
| **WAL 文件膨胀** | 定期执行 `PRAGMA wal_checkpoint(TRUNCATE)` 将 WAL 合并回主文件，控制 WAL 文件大小。 |

### 8.7 扩展路线

当单用户量超过 SQLite 合理范围（> 10,000 活跃用户）时的迁移路径：

```
当前: SQLite (better-sqlite3) + Drizzle ORM
        │
        ▼ 第一阶段: 读写分离
  SQLite 主库 + LiteFS 分布式复制
        │
        ▼ 第二阶段: 完全迁移
  PostgreSQL / Turso (libSQL) 
  ── schema 兼容，Drizzle ORM 切换驱动即可
```

> Drizzle ORM 支持多种数据库驱动，schema 定义基本可复用，迁移成本可控。

---

> **文档版本**: v1.0  
> **最后更新**: 2026-06-09  
> **维护者**: Arcane 项目组