# Arcane 密码管理器 — API 接口规范

> **Base URL:** `/api/v1`  
> **Content-Type:** `application/json`（所有请求均需携带）  
> **字符编码:** UTF-8

---

## 1. 通用约定

### 1.1 响应格式

所有 API 响应统一采用以下 JSON 结构：

```json
{
  "success": true,
  "data": { },
  "error": {
    "code": "ERROR_CODE",
    "message": "人类可读的错误描述"
  }
}
```

- `success` — 请求是否成功。
- `data` — 成功时返回的业务数据，类型为泛型 `T`。
- `error` — 失败时返回的错误信息；成功时为 `null` 或不存在。

### 1.2 认证方式

需要认证的接口必须在请求头中携带 JWT：

```
Authorization: Bearer <token>
```

### 1.3 分页约定

支持分页的列表接口统一使用以下查询参数：

| 参数    | 类型   | 默认值 | 说明                   |
| ------- | ------ | ------ | ---------------------- |
| `page`  | number | 1      | 页码，从 1 开始        |
| `limit` | number | 20     | 每页条数，最大 100     |
| `search`| string | 空     | 模糊搜索关键词         |

分页响应中额外返回：

| 字段         | 类型   | 说明           |
| ------------ | ------ | -------------- |
| `total`      | number | 总记录数       |
| `page`       | number | 当前页码       |
| `totalPages` | number | 总页数         |

### 1.4 错误码全集

| 错误码                  | HTTP 状态码 | 说明                         |
| ----------------------- | ----------- | ---------------------------- |
| `AUTH_INVALID_PASSWORD` | 401         | 主密码错误                   |
| `AUTH_2FA_REQUIRED`     | 401         | 需要进行二次验证             |
| `AUTH_2FA_INVALID`      | 401         | 二次验证码无效               |
| `VAULT_NOT_FOUND`       | 404         | 指定的凭据项不存在           |
| `VAULT_DECRYPT_FAILED`  | 500         | 凭据解密失败                 |
| `VALIDATION_ERROR`      | 400         | 请求参数校验失败             |
| `RATE_LIMITED`          | 429         | 请求频率超限，请稍后重试     |
| `INTERNAL_ERROR`        | 500         | 服务器内部错误               |

---

## 2. 认证接口（Auth）

### 2.1 注册

使用主密码注册新账户。

```
POST /auth/register
```

**认证要求：** 无  
**频率限制：** 每 IP 每小时 5 次

**请求体：**

| 字段                  | 类型   | 必填 | 说明                     |
| --------------------- | ------ | ---- | ------------------------ |
| `masterPassword`      | string | 是   | 主密码，最少 12 个字符   |
| `masterPasswordHint`  | string | 否   | 主密码提示               |

**请求示例：**

```json
{
  "masterPassword": "MyS3cur3P@ssw0rd!",
  "masterPasswordHint": "常用的那个长密码"
}
```

**成功响应（201）：**

```json
{
  "success": true,
  "data": {
    "userId": "usr_a1b2c3d4e5",
    "token": "eyJhbGciOiJIUzI1NiIs...",
    "refreshToken": "dGhpcyBpcyBhIHJlZnJl...",
    "expiresIn": 3600
  }
}
```

**可能错误码：** `VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

### 2.2 登录

使用主密码登录。

```
POST /auth/login
```

**认证要求：** 无  
**频率限制：** 每 IP 每分钟 10 次

**请求体：**

| 字段             | 类型   | 必填 | 说明       |
| ---------------- | ------ | ---- | ---------- |
| `masterPassword` | string | 是   | 主密码     |

**请求示例：**

```json
{
  "masterPassword": "MyS3cur3P@ssw0rd!"
}
```

**成功响应（200）— 未开启 2FA：**

```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIs...",
    "refreshToken": "dGhpcyBpcyBhIHJlZnJl...",
    "expiresIn": 3600
  }
}
```

**成功响应（200）— 已开启 2FA：**

```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIs...",
    "refreshToken": "dGhpcyBpcyBhIHJlZnJl...",
    "requires2FA": true
  }
}
```

当 `requires2FA` 为 `true` 时，后续请求仍需调用 `/auth/2fa/verify` 完成二次验证；此阶段签发的 `token` 为临时令牌，仅允许访问 2FA 相关接口。

**可能错误码：** `AUTH_INVALID_PASSWORD`、`VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

### 2.3 刷新令牌

使用 Refresh Token 获取新的 JWT。

```
POST /auth/refresh
```

**认证要求：** 无（依赖 `refreshToken`）  
**频率限制：** 每用户每分钟 5 次

**请求体：**

| 字段           | 类型   | 必填 | 说明              |
| -------------- | ------ | ---- | ----------------- |
| `refreshToken` | string | 是   | 有效的刷新令牌    |

**请求示例：**

```json
{
  "refreshToken": "dGhpcyBpcyBhIHJlZnJl..."
}
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIs...",
    "refreshToken": "bmV3IHJlZnJlc2ggdG9r...",
    "expiresIn": 3600
  }
}
```

> Refresh Token 采用轮换策略：每次刷新后，旧的 Refresh Token 立即失效，并签发一对新的 Token。

**可能错误码：** `AUTH_INVALID_PASSWORD`（Refresh Token 无效或已过期）、`VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

### 2.4 启用双因素认证

生成 TOTP 密钥并返回配置信息。

```
POST /auth/2fa/setup
```

**认证要求：** 是（Bearer Token）  
**2FA 要求：** 否  
**频率限制：** 每用户每小时 3 次

**请求体：**

| 字段    | 类型   | 必填 | 说明                                      |
| ------- | ------ | ---- | ----------------------------------------- |
| `token` | string | 是   | 当前生成的 TOTP 码，用于验证客户端已正确配置 |

**请求示例：**

```json
{
  "token": "482916"
}
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "secret": "JBSWY3DPEHPK3PXP",
    "qrCodeUrl": "otpauth://totp/Arcane:user@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Arcane",
    "backupCodes": [
      "a1b2-c3d4-e5f6",
      "g7h8-i9j0-k1l2",
      "m3n4-o5p6-q7r8",
      "s9t0-u1v2-w3x4",
      "y5z6-a7b8-c9d0"
    ]
  }
}
```

**可能错误码：** `AUTH_2FA_INVALID`（TOTP 验证码错误）、`VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

### 2.5 验证双因素认证

验证用户输入的 TOTP 码或备用恢复码。

```
POST /auth/2fa/verify
```

**认证要求：** 是（Bearer Token，可使用临时令牌）  
**2FA 要求：** 否（本接口用于完成二次验证流程）  
**频率限制：** 每用户每分钟 10 次

**请求体：**

| 字段         | 类型   | 必填 | 说明                               |
| ------------ | ------ | ---- | ---------------------------------- |
| `token`      | string | 是   | TOTP 动态码（6 位数字）            |
| `backupCode` | string | 否   | 备用恢复码，格式 `xxxx-xxxx-xxxx`  |

> `token` 与 `backupCode` 二选一即可；若同时提供，优先验证 `backupCode`。

**请求示例：**

```json
{
  "token": "482916"
}
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "verified": true
  }
}
```

**可能错误码：** `AUTH_2FA_INVALID`、`VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

### 2.6 禁用双因素认证

关闭当前账户的 2FA。

```
DELETE /auth/2fa
```

**认证要求：** 是（Bearer Token，需完整权限）  
**2FA 要求：** 是  
**频率限制：** 每用户每小时 3 次

**请求体：**

| 字段    | 类型   | 必填 | 说明                                    |
| ------- | ------ | ---- | --------------------------------------- |
| `token` | string | 是   | 当前有效的 TOTP 码，用于确认操作者身份  |

**请求示例：**

```json
{
  "token": "482916"
}
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "success": true
  }
}
```

**可能错误码：** `AUTH_2FA_INVALID`、`VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

## 3. 凭据库接口（Vault）

所有 Vault 接口均要求：
- **认证要求：** 是（Bearer Token，需完整权限）
- **2FA 要求：** 是（如需二次验证）

### 3.1 凭据列表

分页查询凭据项，支持搜索和标签筛选。

```
GET /vault/items
```

**频率限制：** 每用户每分钟 60 次

**查询参数：**

| 参数     | 类型   | 必填 | 默认值 | 说明                         |
| -------- | ------ | ---- | ------ | ---------------------------- |
| `page`   | number | 否   | 1      | 页码                         |
| `limit`  | number | 否   | 20     | 每页条数（最大 100）         |
| `search` | string | 否   | 空     | 对标题、用户名、URL 模糊搜索 |
| `tag`    | string | 否   | 空     | 按标签精确筛选               |

**请求示例：**

```
GET /api/v1/vault/items?page=1&limit=20&search=github&tag=dev
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "vlt_f1g2h3i4j5",
        "title": "GitHub",
        "username": "octocat",
        "url": "https://github.com",
        "notes": "个人账号",
        "tags": ["dev", "social"],
        "createdAt": "2026-06-09T08:30:00Z",
        "updatedAt": "2026-06-09T10:15:00Z"
      }
    ],
    "total": 42,
    "page": 1,
    "totalPages": 3
  }
}
```

> 列表中不返回密码字段，需通过详情接口单独获取并解密。

**可能错误码：** `VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

### 3.2 创建凭据

新增一条凭据记录。

```
POST /vault/items
```

**频率限制：** 每用户每分钟 30 次

**请求体：**

| 字段       | 类型     | 必填 | 说明                       |
| ---------- | -------- | ---- | -------------------------- |
| `title`    | string   | 是   | 标题，最大 255 字符        |
| `username` | string   | 否   | 用户名 / 邮箱              |
| `password` | string   | 是   | 密码（客户端加密后提交）   |
| `url`      | string   | 否   | 关联网址（需合法 URL）     |
| `notes`    | string   | 否   | 备注，最大 5000 字符       |
| `tags`     | string[] | 否   | 标签列表，每个标签最大 50 字符 |

**请求示例：**

```json
{
  "title": "GitHub",
  "username": "octocat",
  "password": "aGVsbG8gd29ybGQ=",
  "url": "https://github.com",
  "notes": "个人账号",
  "tags": ["dev", "social"]
}
```

**成功响应（201）：**

```json
{
  "success": true,
  "data": {
    "id": "vlt_f1g2h3i4j5",
    "createdAt": "2026-06-09T12:00:00Z"
  }
}
```

**可能错误码：** `VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

### 3.3 获取凭据详情

获取单条凭据的完整信息（含解密后的密码）。

```
GET /vault/items/:id
```

**频率限制：** 每用户每分钟 60 次

**路径参数：**

| 参数 | 类型   | 说明     |
| ---- | ------ | -------- |
| `id` | string | 凭据 ID  |

**请求示例：**

```
GET /api/v1/vault/items/vlt_f1g2h3i4j5
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "item": {
      "id": "vlt_f1g2h3i4j5",
      "title": "GitHub",
      "username": "octocat",
      "password": "MyGitHubP@ss!",
      "url": "https://github.com",
      "notes": "个人账号",
      "tags": ["dev", "social"],
      "createdAt": "2026-06-08T10:00:00Z",
      "updatedAt": "2026-06-09T08:30:00Z"
    }
  }
}
```

> `password` 字段在返回前由服务端解密。列表接口不返回此字段。

**可能错误码：** `VAULT_NOT_FOUND`、`VAULT_DECRYPT_FAILED`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

### 3.4 更新凭据

修改指定凭据项的部分或全部字段。

```
PUT /vault/items/:id
```

**频率限制：** 每用户每分钟 30 次

**路径参数：**

| 参数 | 类型   | 说明     |
| ---- | ------ | -------- |
| `id` | string | 凭据 ID  |

**请求体（所有字段可选，仅提交需要变更的字段）：**

| 字段       | 类型     | 说明                     |
| ---------- | -------- | ------------------------ |
| `title`    | string   | 标题，最大 255 字符      |
| `username` | string   | 用户名 / 邮箱            |
| `password` | string   | 密码（客户端加密后提交） |
| `url`      | string   | 关联网址                 |
| `notes`    | string   | 备注，最大 5000 字符     |
| `tags`     | string[] | 标签列表                 |

**请求示例：**

```json
{
  "password": "bmV3IHBhc3N3b3Jk",
  "notes": "已更新为2026年的新密码"
}
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "updatedAt": "2026-06-09T14:30:00Z"
  }
}
```

**可能错误码：** `VAULT_NOT_FOUND`、`VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

### 3.5 删除凭据

软删除一条凭据（标记为已删除，30 天内可恢复）。

```
DELETE /vault/items/:id
```

**频率限制：** 每用户每分钟 30 次

**路径参数：**

| 参数 | 类型   | 说明     |
| ---- | ------ | -------- |
| `id` | string | 凭据 ID  |

**请求示例：**

```
DELETE /api/v1/vault/items/vlt_f1g2h3i4j5
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "success": true
  }
}
```

**可能错误码：** `VAULT_NOT_FOUND`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

## 4. 导出 / 导入接口

### 4.1 导出凭据库

加密导出全部凭据数据。

```
POST /vault/export
```

**认证要求：** 是（Bearer Token，需完整权限）  
**2FA 要求：** 是  
**频率限制：** 每用户每小时 5 次

**请求体：**

| 字段             | 类型   | 必填 | 说明                              |
| ---------------- | ------ | ---- | --------------------------------- |
| `exportPassword` | string | 是   | 导出文件加密密码，最少 12 个字符  |
| `format`         | string | 是   | 导出格式，可选 `json` 或 `csv`    |

**请求示例：**

```json
{
  "exportPassword": "Ex0rtP@ssw0rd!",
  "format": "json"
}
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "data": "eyJlbmNyeXB0ZWQiOiAidHJ1ZSIsICJkYXRhIjogIi4uLiJ9",
    "filename": "arcane-export-20260609-143000.json.enc"
  }
}
```

**可能错误码：** `VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

### 4.2 导入凭据库

将加密的导出数据导入凭据库。

```
POST /vault/import
```

**认证要求：** 是（Bearer Token，需完整权限）  
**2FA 要求：** 是  
**频率限制：** 每用户每小时 3 次

**请求体：**

| 字段             | 类型   | 必填 | 说明                              |
| ---------------- | ------ | ---- | --------------------------------- |
| `data`           | string | 是   | 加密的导出数据（Base64 编码）     |
| `importPassword` | string | 是   | 导出时设置的解密密码              |
| `format`         | string | 是   | 数据格式，可选 `json` 或 `csv`    |

**请求示例：**

```json
{
  "data": "eyJlbmNyeXB0ZWQiOiAidHJ1ZSIsICJkYXRhIjogIi4uLiJ9",
  "importPassword": "Ex0rtP@ssw0rd!",
  "format": "json"
}
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "imported": 35,
    "skipped": 2,
    "errors": [
      "条目 'old-twitter' 因数据格式错误已跳过",
      "条目 'deleted-account' 因标题重复已跳过"
    ]
  }
}
```

> `skipped` 包含因格式错误、重复标题等原因跳过的条目数；`errors` 数组详细说明每条跳过原因（最多返回前 50 条）。

**可能错误码：** `VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

## 5. 设置接口（Settings）

所有设置接口均要求：
- **认证要求：** 是（Bearer Token，需完整权限）
- **2FA 要求：** 是

### 5.1 获取设置

获取当前用户的所有偏好设置。

```
GET /settings
```

**频率限制：** 每用户每分钟 30 次

**请求示例：**

```
GET /api/v1/settings
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "theme": "dark",
    "language": "zh-CN",
    "autoLockTimeout": 300,
    "clipboardClearTimeout": 30,
    "passwordGeneration": {
      "length": 20,
      "includeUppercase": true,
      "includeLowercase": true,
      "includeNumbers": true,
      "includeSymbols": true
    },
    "biometricEnabled": false,
    "syncEnabled": true
  }
}
```

**可能错误码：** `RATE_LIMITED`、`INTERNAL_ERROR`

---

### 5.2 更新设置

修改用户偏好设置（支持部分更新）。

```
PUT /settings
```

**频率限制：** 每用户每分钟 10 次

**请求体（所有字段可选，仅提交需要变更的字段）：**

```json
{
  "theme": "light",
  "autoLockTimeout": 600,
  "passwordGeneration": {
    "length": 24
  }
}
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {
    "theme": "light",
    "language": "zh-CN",
    "autoLockTimeout": 600,
    "clipboardClearTimeout": 30,
    "passwordGeneration": {
      "length": 24,
      "includeUppercase": true,
      "includeLowercase": true,
      "includeNumbers": true,
      "includeSymbols": true
    },
    "biometricEnabled": false,
    "syncEnabled": true
  }
}
```

**可能错误码：** `VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

### 5.3 修改主密码

更改当前账户的主密码。

```
POST /settings/change-password
```

**频率限制：** 每用户每小时 3 次

**请求体：**

| 字段               | 类型   | 必填 | 说明                     |
| ------------------ | ------ | ---- | ------------------------ |
| `currentPassword`  | string | 是   | 当前主密码               |
| `newPassword`      | string | 是   | 新主密码，最少 12 个字符 |
| `newPasswordHint`  | string | 否   | 新密码提示               |

**请求示例：**

```json
{
  "currentPassword": "MyS3cur3P@ssw0rd!",
  "newPassword": "EvenM0reS3cur3!!",
  "newPasswordHint": "比旧密码更长的那个"
}
```

**成功响应（200）：**

```json
{
  "success": true,
  "data": {}
}
```

> 修改成功后，所有现有 Token 立即失效，客户端需使用新密码重新登录。

**可能错误码：** `AUTH_INVALID_PASSWORD`、`VALIDATION_ERROR`、`RATE_LIMITED`、`INTERNAL_ERROR`

---

## 6. 接口总览速查表

| 方法   | 路径                        | 说明           | 认证 | 2FA  | 频率限制          |
| ------ | --------------------------- | -------------- | ---- | ---- | ----------------- |
| POST   | `/auth/register`            | 注册           | 否   | —    | 5 次/小时/IP      |
| POST   | `/auth/login`               | 登录           | 否   | —    | 10 次/分钟/IP     |
| POST   | `/auth/refresh`             | 刷新令牌       | 否   | —    | 5 次/分钟/用户    |
| POST   | `/auth/2fa/setup`           | 启用 2FA       | 是   | 否   | 3 次/小时/用户    |
| POST   | `/auth/2fa/verify`          | 验证 2FA       | 是\* | 否   | 10 次/分钟/用户   |
| DELETE | `/auth/2fa`                 | 禁用 2FA       | 是   | 是   | 3 次/小时/用户    |
| GET    | `/vault/items`              | 凭据列表       | 是   | 是   | 60 次/分钟/用户   |
| POST   | `/vault/items`              | 创建凭据       | 是   | 是   | 30 次/分钟/用户   |
| GET    | `/vault/items/:id`          | 凭据详情       | 是   | 是   | 60 次/分钟/用户   |
| PUT    | `/vault/items/:id`          | 更新凭据       | 是   | 是   | 30 次/分钟/用户   |
| DELETE | `/vault/items/:id`          | 删除凭据       | 是   | 是   | 30 次/分钟/用户   |
| POST   | `/vault/export`             | 导出凭据库     | 是   | 是   | 5 次/小时/用户    |
| POST   | `/vault/import`             | 导入凭据库     | 是   | 是   | 3 次/小时/用户    |
| GET    | `/settings`                 | 获取设置       | 是   | 是   | 30 次/分钟/用户   |
| PUT    | `/settings`                 | 更新设置       | 是   | 是   | 10 次/分钟/用户   |
| POST   | `/settings/change-password` | 修改主密码     | 是   | 是   | 3 次/小时/用户    |

> `认证` 列中带 `*` 表示可使用登录阶段签发的临时令牌。

---

## 7. 补充说明

### 7.1 数据加密模型

- 所有敏感数据（密码、备注等）在离开客户端之前必须由客户端使用主密码派生密钥进行加密。
- 服务端仅存储密文，除导出/导入场景外不持有解密密钥。
- 主密码从不在服务端以明文或可逆形式存储（仅存储 Argon2id 哈希）。

### 7.2 JWT 令牌策略

| 属性       | Access Token       | Refresh Token          |
| ---------- | ------------------ | ---------------------- |
| 有效期     | 1 小时             | 7 天                   |
| 存储位置   | 内存（客户端）     | 安全存储（客户端）     |
| 轮换策略   | 过期后使用刷新接口 | 每次刷新时一并轮换     |

### 7.3 频率限制

- 超出限制时返回 HTTP 429，`Retry-After` 头指示可重试的秒数。
- 错误响应中 `error.code` 为 `RATE_LIMITED`。

### 7.4 HTTP 状态码总结

| 状态码 | 含义                       |
| ------ | -------------------------- |
| 200    | 请求成功                   |
| 201    | 创建成功                   |
| 400    | 请求参数校验失败           |
| 401    | 认证失败或令牌无效         |
| 404    | 资源不存在                 |
| 429    | 请求频率超限               |
| 500    | 服务器内部错误             |