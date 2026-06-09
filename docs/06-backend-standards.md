# Arcane 后端编码规范

---

## 1. 总体原则

### 1.1 Clean Architecture 分层

后端代码严格遵循三层架构，各层职责明确、单向依赖：

```
┌─────────────────────────────────────────────────────────────┐
│                     Controller 层                            │
│  - 仅处理 HTTP 请求/响应                                     │
│  - 参数提取与格式校验委托中间件                               │
│  - 调用 Service，组装响应                                    │
│  - 不包含任何业务逻辑                                        │
└──────────────────────────┬──────────────────────────────────┘
                           │ 依赖
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                     Service 层                               │
│  - 全部业务逻辑                                              │
│  - 无状态，可独立测试                                        │
│  - 不感知 HTTP 上下文 (req/res)                              │
│  - 通过 Repository 接口访问数据                              │
└──────────────────────────┬──────────────────────────────────┘
                           │ 依赖
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                    Repository 层                             │
│  - 封装数据库访问 (Drizzle ORM)                              │
│  - 仅负责 CRUD，不含业务判断                                │
│  - 返回领域对象或 DTO，不暴露数据库实现细节                  │
└─────────────────────────────────────────────────────────────┘
```

### 1.2 依赖注入 (DI)

- 所有 Service 和 Repository 通过构造函数注入依赖
- 在模块入口文件统一组装依赖链
- 便于单元测试中替换为 mock/fake

```typescript
// 示例：依赖注入模式
class VaultService {
  constructor(
    private readonly vaultRepo: VaultRepository,
    private readonly cryptoService: CryptoService,
    private readonly auditService: AuditService,
  ) {}
  
  async createEntry(userId: string, data: CreateEntryDTO): Promise<Entry> {
    // 业务逻辑...
  }
}
```

### 1.3 单一职责原则 (SRP)

- 每个模块、每个类、每个函数只做一件事
- Controller 不直接调用 Repository
- Service 不直接操作 req/res 对象
- Middleware 每个只负责一个横切关注点

---

## 2. 命名规范

### 2.1 文件命名

统一使用 **kebab-case**（小写字母 + 连字符）：

| 文件类型 | 示例 |
|---|---|
| 控制器 | `vault.controller.ts` |
| 服务 | `vault.service.ts` |
| 仓库 | `vault.repository.ts` |
| 中间件 | `auth.middleware.ts` |
| 校验 | `vault.schema.ts` |
| 类型定义 | `vault.types.ts` |
| 工具函数 | `crypto.utils.ts` |
| 常量 | `error-codes.constant.ts` |
| 测试 | `vault.service.test.ts` |

### 2.2 类命名

使用 **PascalCase**（大驼峰）：

```typescript
class VaultController { }
class VaultService { }
class VaultRepository { }
class AuthMiddleware { }
class AppError extends Error { }
```

### 2.3 函数命名

使用 **camelCase**（小驼峰）：

```typescript
// ✅ 正确
async function createEntry(data: CreateEntryDTO): Promise<Entry> { }
function validatePassword(password: string): boolean { }
function deriveEncryptionKey(masterKey: Buffer, context: string): Buffer { }

// ❌ 错误
async function CreateEntry(data: CreateEntryDTO): Promise<Entry> { }
function validate_password(password: string): boolean { }
function derive-encryption-key(masterKey: Buffer, context: string): Buffer { }
```

### 2.4 常量命名

使用 **UPPER_SNAKE_CASE**：

```typescript
// ✅ 正确
const MAX_PASSWORD_LENGTH = 128;
const DEFAULT_VAULT_NAME = 'Personal';
const AUTH_TOKEN_EXPIRY_MS = 15 * 60 * 1000;
const ARGON2_MEMORY_COST = 65536;
```

---

## 3. 模块结构规范

每个业务模块的标准目录结构：

```
modules/vault/
├── vault.controller.ts      # HTTP 层：路由处理
├── vault.service.ts         # 业务逻辑层
├── vault.repository.ts      # 数据访问层
├── vault.schema.ts          # Zod 校验 schema
├── vault.types.ts           # 模块类型定义
├── vault.service.test.ts    # Service 单元测试
├── vault.controller.test.ts # Controller 集成测试
└── index.ts                 # 模块导出入口
```

### 3.1 Controller 规范

Controller 必须保持 **薄**，仅做以下事情：

- 从 `req` 中提取参数（由中间件预先校验）
- 调用对应的 Service 方法
- 组装并返回 HTTP 响应

```typescript
// ✅ 正确的 Controller 示例
class VaultController {
  constructor(private readonly vaultService: VaultService) {}

  async getEntry(req: Request, res: Response): Promise<void> {
    const { id } = req.params;
    const userId = req.user!.id;
    
    const entry = await this.vaultService.getEntry(userId, id);
    
    res.status(200).json({ data: entry });
  }

  async deleteEntry(req: Request, res: Response): Promise<void> {
    const { id } = req.params;
    const userId = req.user!.id;
    
    await this.vaultService.deleteEntry(userId, id);
    
    res.status(204).send();
  }
}

// ❌ 错误：Controller 中包含业务逻辑
class VaultController {
  async createEntry(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;
    const { encryptedData, integrityHash } = req.body;
    
    // ❌ 不要在 Controller 中做业务判断
    if (encryptedData.length > 10240) {
      return res.status(400).json({ error: 'Data too large' });
    }
    
    // ❌ 不要直接调用 Repository
    const entry = await vaultRepo.insert({...});
    
    // ❌ 不要在 Controller 中处理加密
    const verified = crypto.verify(encryptedData, integrityHash);
    if (!verified) {
      return res.status(400).json({ error: 'Integrity check failed' });
    }
  }
}
```

### 3.2 Service 规范

Service 层承载全部业务逻辑，必须满足：

- **无状态**：不存储任何请求相关的状态
- **无副作用**：不直接操作 I/O，通过注入的 Repository 进行
- **可测试性**：所有外部依赖通过构造函数注入
- **不感知 HTTP**：参数和返回值均为领域对象，不涉及 req/res

```typescript
// ✅ 正确的 Service 示例
class VaultService {
  constructor(
    private readonly vaultRepo: VaultRepository,
    private readonly auditService: AuditService,
  ) {}

  async getEntry(userId: string, entryId: string): Promise<Entry> {
    const entry = await this.vaultRepo.findById(entryId);
    
    if (!entry) {
      throw new AppError('Entry not found', 404, 'ENTRY_NOT_FOUND');
    }
    
    if (entry.userId !== userId) {
      throw new AppError('Access denied', 403, 'ACCESS_DENIED');
    }
    
    await this.auditService.log('vault.read', userId, { entryId });
    
    return entry;
  }
}
```

### 3.3 Middleware 规范

每个 Middleware 遵循单一职责：

```typescript
// ✅ 独立的认证中间件
async function authMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);
  
  if (!token) {
    throw new AuthError('Missing authentication token');
  }
  
  const payload = await verifyToken(token);
  req.user = payload;
  next();
}

// ✅ 独立的校验中间件（复用 Zod schema）
function validate(schema: ZodSchema) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    
    if (!result.success) {
      throw new ValidationError('Invalid request body', result.error.issues);
    }
    
    req.body = result.data;
    next();
  };
}
```

### 3.4 Crypto 模块规范

加密模块必须为 **纯函数**，无任何副作用：

```typescript
// ✅ 纯函数：输入确定，输出确定，无副作用
function deriveKey(masterKey: Buffer, context: string): Buffer {
  return hkdfExpand(masterKey, context, 32);
}

function encrypt(plaintext: Buffer, key: Buffer): EncryptedData {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  
  return { iv, ciphertext, authTag };
}

function decrypt(encrypted: EncryptedData, key: Buffer): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', key, encrypted.iv);
  decipher.setAuthTag(encrypted.authTag);
  
  return Buffer.concat([decipher.update(encrypted.ciphertext), decipher.final()]);
}

// ❌ 错误：加密函数中有副作用
function encryptAndLog(plaintext: Buffer, key: Buffer): EncryptedData {
  const result = encrypt(plaintext, key);
  logger.info('Data encrypted');  // ❌ 副作用：日志记录
  return result;
}
```

---

## 4. 错误处理

### 4.1 自定义错误类

定义分层错误类体系：

```typescript
// 基础错误类
class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  
  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

// 业务错误子类
class ValidationError extends AppError {
  public readonly issues: ZodIssue[];
  
  constructor(message: string, issues: ZodIssue[]) {
    super(message, 400, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
    this.issues = issues;
  }
}

class AuthError extends AppError {
  constructor(message: string, code = 'AUTH_ERROR') {
    super(message, 401, code);
    this.name = 'AuthError';
  }
}

class CryptoError extends AppError {
  constructor(message: string, code = 'CRYPTO_ERROR') {
    super(message, 500, code);
    this.name = 'CryptoError';
  }
}
```

### 4.2 全局错误处理中间件

使用 Express 全局错误处理中间件统一捕获所有错误：

```typescript
function errorHandler(err: Error, req: Request, res: Response, next: NextFunction): void {
  // 记录完整错误信息（仅服务端日志）
  logger.error('Unhandled error', {
    error: err.message,
    stack: err.stack,
    requestId: req.id,
    path: req.path,
    method: req.method,
  });

  // 已知的应用错误
  if (err instanceof AppError) {
    const response: Record<string, unknown> = {
      error: {
        message: err.message,
        code: err.code,
      },
    };

    if (err instanceof ValidationError) {
      response.error.issues = err.issues;
    }

    res.status(err.statusCode).json(response);
    return;
  }

  // ❌ 绝不对客户端暴露堆栈信息
  res.status(500).json({
    error: {
      message: 'Internal Server Error',
      code: 'INTERNAL_ERROR',
    },
  });
}
```

### 4.3 错误处理原则

- 所有异步操作使用 `try/catch` 或不抛出异常的包装
- Express 5 原生支持 async error 传递到错误中间件
- **绝不向客户端暴露 `stack trace` 或内部实现细节**
- 生产环境中错误消息需对客户端友好，详细错误仅记录到日志

---

## 5. 输入校验

### 5.1 Zod Schema

所有外部输入必须使用 Zod 定义校验 schema，放在 `packages/shared/src/schemas/` 中供前后端共享：

```typescript
// packages/shared/src/schemas/vault.schema.ts
import { z } from 'zod';

export const createEntrySchema = z.object({
  encryptedData: z.string().min(1).max(10240),
  integrityHash: z.string().min(64).max(128),
  metadata: z.object({
    category: z.string().max(50).optional(),
    favorite: z.boolean().optional(),
    tags: z.array(z.string().max(30)).max(10).optional(),
  }).optional(),
});

export const updateEntrySchema = createEntrySchema.partial();

export const entryIdSchema = z.object({
  id: z.string().uuid(),
});

// 类型自动推导
export type CreateEntryDTO = z.infer<typeof createEntrySchema>;
export type UpdateEntryDTO = z.infer<typeof updateEntrySchema>;
```

### 5.2 可复用校验中间件

封装 Zod 校验为通用中间件：

```typescript
// apps/server/src/middleware/validate.middleware.ts
function validate(schema: ZodSchema, source: 'body' | 'query' | 'params' = 'body') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const data = req[source];
    const result = schema.safeParse(data);
    
    if (!result.success) {
      throw new ValidationError('Invalid input', result.error.issues);
    }
    
    req[source] = result.data;
    next();
  };
}

// 使用示例
router.post(
  '/api/v1/vault/entries',
  authMiddleware,
  validate(createEntrySchema),
  vaultController.createEntry,
);
```

---

## 6. 安全规范

### 6.1 速率限制

认证相关端点必须启用速率限制：

```typescript
import rateLimit from 'express-rate-limit';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,   // 15 分钟窗口
  max: 10,                      // 每个 IP 最多 10 次请求
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: 'Too many requests', code: 'RATE_LIMITED' } },
});

// 仅对认证端点应用
app.use('/api/v1/auth/login', authLimiter);
app.use('/api/v1/auth/register', authLimiter);
app.use('/api/v1/auth/recover', authLimiter);
```

### 6.2 HTTP 安全头

使用 `helmet` 设置安全响应头：

```typescript
import helmet from 'helmet';

app.use(helmet({
  contentSecurityPolicy: false,  // 后端 API 不需要 CSP
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
}));
```

### 6.3 CORS 白名单

仅允许明确的来源：

```typescript
const ALLOWED_ORIGINS = [
  'https://arcane.app',
  'https://app.arcane.dev',
  'http://localhost:5173',       // 开发环境
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  maxAge: 86400,
}));
```

### 6.4 输入清理

- 所有字符串输入通过 Zod `trim()` + 长度限制
- HTML / Markdown 内容需额外转义
- 文件上传严格限制 MIME 类型和大小

```typescript
// Zod 内置清理
const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(12).max(128),  // 主密码哈希，不是明文
});
```

### 6.5 SQL 注入防护

使用 Drizzle ORM 的参数化查询，**禁止拼接 SQL**：

```typescript
// ✅ 正确：Drizzle 参数化查询，自动防注入
const entry = await db
  .select()
  .from(vaultEntries)
  .where(and(
    eq(vaultEntries.id, entryId),
    eq(vaultEntries.userId, userId),
  ))
  .limit(1);

// ❌ 禁止：任何形式的 SQL 字符串拼接
const query = `SELECT * FROM vault_entries WHERE id = '${entryId}'`;  // 绝不使用
```

### 6.6 敏感数据保护

- **禁止**在日志中输出密码、token、密钥等敏感信息
- 日志记录前检查并脱敏敏感字段

```typescript
// 日志脱敏工具
const SENSITIVE_FIELDS = ['password', 'token', 'secret', 'encryptedData', 'masterKey'];

function sanitizeForLogging(obj: Record<string, unknown>): Record<string, unknown> {
  const sanitized = { ...obj };
  for (const key of Object.keys(sanitized)) {
    if (SENSITIVE_FIELDS.some(field => key.toLowerCase().includes(field))) {
      sanitized[key] = '[REDACTED]';
    }
  }
  return sanitized;
}
```

---

## 7. 日志规范

### 7.1 Winston 日志系统

使用 Winston 3.x 结构化日志，支持多 Transport：

```typescript
import winston from 'winston';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: 'ISO8601' }),
    winston.format.errors({ stack: true }),
    winston.format.json(),
  ),
  defaultMeta: { service: 'arcane-api' },
  transports: [
    new winston.transports.Console({
      format: process.env.NODE_ENV === 'development'
        ? winston.format.combine(winston.format.colorize(), winston.format.simple())
        : winston.format.json(),
    }),
  ],
});
```

### 7.2 日志级别使用

| 级别 | 用途 | 示例 |
|---|---|---|
| `error` | 系统错误、需要人工介入 | 数据库连接失败、加密异常 |
| `warn` | 潜在问题、降级行为 | 速率限制触发、配置缺失 |
| `info` | 关键业务节点 | 用户注册、密码库操作 |
| `debug` | 调试信息（仅开发环境） | SQL 查询、请求参数 |
| `verbose` | 详细流程 | 中间件链执行顺序 |

```typescript
// 使用示例
logger.info('User registered successfully', { userId, requestId: req.id });
logger.warn('Rate limit triggered', { ip: req.ip, path: req.path });
logger.error('Database connection failed', { error: err.message, requestId: req.id });
```

### 7.3 结构化日志格式

所有日志输出为 JSON 格式，便于日志聚合系统（如 ELK、Loki）解析：

```json
{
  "timestamp": "2026-06-09T10:30:00.000+08:00",
  "level": "info",
  "message": "Vault entry created",
  "service": "arcane-api",
  "requestId": "req_abc123",
  "userId": "usr_xyz789",
  "entryId": "ent_001",
  "duration": 12
}
```

### 7.4 Request ID 追踪

每个请求携带唯一 ID，贯穿整个请求生命周期：

```typescript
function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId = req.headers['x-request-id'] as string || crypto.randomUUID();
  req.id = requestId;
  res.setHeader('X-Request-ID', requestId);
  next();
}
```

---

## 8. 测试规范

### 8.1 测试框架

统一使用 **Vitest**：

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      thresholds: {
        lines: 85,
        functions: 85,
        branches: 85,
        statements: 85,
      },
      exclude: [
        'node_modules/',
        'dist/',
        '**/*.config.*',
        '**/types/',
        '**/drizzle/',
      ],
    },
  },
});
```

### 8.2 最低覆盖率要求

| 指标 | 最低要求 |
|---|---|
| Lines | ≥ 85% |
| Functions | ≥ 85% |
| Branches | ≥ 85% |
| Statements | ≥ 85% |

### 8.3 测试命名规范

```
describe('[模块名] - [被测试的类/函数]', () => {
  describe('[方法名]', () => {
    it('should [预期行为] when [条件/场景]', () => { });
  });
});
```

```typescript
// ✅ 正确的测试命名
describe('VaultService - createEntry', () => {
  it('should create a vault entry successfully when valid data is provided', async () => {
    // ...
  });

  it('should throw AppError when user tries to exceed entry limit', async () => {
    // ...
  });

  it('should throw AppError when vault does not belong to user', async () => {
    // ...
  });
});

describe('CryptoService - encrypt', () => {
  it('should return ciphertext and iv when given valid plaintext and key', () => {
    // ...
  });

  it('should produce different ciphertext for the same plaintext due to random IV', () => {
    // ...
  });

  it('should throw CryptoError when key length is invalid', () => {
    // ...
  });
});
```

### 8.4 测试分层

| 类型 | 范围 | 工具 | 目标 |
|---|---|---|---|
| 单元测试 | Service、工具函数、Crypto 模块 | Vitest + fake/mock | 覆盖率主体 |
| 集成测试 | Controller + Middleware 链 | Vitest + supertest | 核心 API 流程 |
| E2E | 完整用户场景 | Playwright | 关键用户路径 |

---

## 9. 环境变量管理

### 9.1 .env.example 模板

项目根目录维护 `.env.example` 作为环境变量文档，**绝不包含真实值**：

```bash
# .env.example - 环境变量模板
# 复制此文件为 .env 并填入真实值

# === 数据库 ===
DATABASE_URL=postgresql://user:password@localhost:5432/arcane

# === JWT 认证 ===
JWT_SECRET=change-me-to-a-random-64-char-string
JWT_EXPIRY=15m

# === 加密 ===
ENCRYPTION_KEY=change-me-to-a-random-256-bit-hex-string

# === 服务 ===
PORT=3000
NODE_ENV=development
LOG_LEVEL=debug

# === CORS ===
CORS_ORIGINS=http://localhost:5173
```

### 9.2 环境变量使用规范

- `.env` 文件加入 `.gitignore`，**绝不提交到版本控制**
- 所有环境变量通过 `process.env` 集中读取并校验
- 启动时校验必需的环境变量是否存在

```typescript
function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export const env = {
  PORT: parseInt(process.env.PORT || '3000', 10),
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL: requireEnv('DATABASE_URL'),
  JWT_SECRET: requireEnv('JWT_SECRET'),
  ENCRYPTION_KEY: requireEnv('ENCRYPTION_KEY'),
} as const;
```

---

## 10. API 版本管理

### 10.1 URL 路径版本化

所有 API 端点使用 URL 前缀进行版本管理：

```
/api/v1/auth/login
/api/v1/auth/register
/api/v1/vault/entries
/api/v1/vault/entries/:id
/api/v1/sharing/invite
/api/v1/audit/logs
```

### 10.2 路由组织

```typescript
import { Router } from 'express';

const router = Router();

router.post('/auth/register', validate(registerSchema), authController.register);
router.post('/auth/login', authLimiter, validate(loginSchema), authController.login);

router.get('/vault/entries', authMiddleware, vaultController.listEntries);
router.post('/vault/entries', authMiddleware, validate(createEntrySchema), vaultController.createEntry);
router.get('/vault/entries/:id', authMiddleware, validate(entryIdSchema, 'params'), vaultController.getEntry);
router.put('/vault/entries/:id', authMiddleware, validate(updateEntrySchema), vaultController.updateEntry);
router.delete('/vault/entries/:id', authMiddleware, validate(entryIdSchema, 'params'), vaultController.deleteEntry);

// 注册到应用根路径
app.use('/api/v1', router);
```

### 10.3 版本升级规则

- 向后不兼容的修改 → 发布新版本（`/api/v2/`）
- 新增端点 → 在现有版本中添加
- 旧版本保持至少 6 个月的过渡期，并返回弃用警告头

```typescript
// 旧版本弃用提示中间件
function deprecationWarning(sunsetDate: string) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('Deprecation', 'true');
    res.setHeader('Sunset', sunsetDate);
    res.setHeader('Link', '</api/v2/>; rel="successor-version"');
    next();
  };
}
```

---

> **文档版本**: v1.0  
> **最后更新**: 2026-06-09  
> **维护者**: Arcane Team