# AGENTS

## 项目上下文

你正在开发 **Arcane**，一个使用5层加密体系的零知识密码管理 Web 应用。所有代码变更必须遵循安全第一原则。

## 核心安全规则（不可违反）

1. **绝不记录明文密码** — 任何日志、错误消息、调试输出都不得包含用户密码或加密密钥
2. **5层加密强制** — 所有存储的密码数据必须经过完整5层加密流水线（Argon2id → AES-256-GCM → Serpent-256 → HMAC-SHA512 → Shamir Secret Sharing）
3. **零知识原则** — 后端/数据库永远不应看到明文密码数据；加密必须在适当层级完成
4. **密钥管理** — 加密密钥不得硬编码，不得提交到版本控制，不得在代码中定义默认值
5. **输入验证** — 所有用户输入（尤其是密码相关）必须使用 Zod schema 严格校验

## 技术栈速查

| 层 | 技术 |
|----|------|
| 前端 | React 19 + TypeScript + MUI 6 + Zustand + Vite |
| 后端 | Node.js + Express 5 + TypeScript + Drizzle ORM |
| 数据库 | SQLite (better-sqlite3) |
| 加密 | argon2, AES-256-GCM, serpent, HMAC-SHA512, shamir-secret-sharing |
| 验证 | Zod |
| 认证 | JWT + TOTP (otplib) |

## 审查检查清单

修改代码前，验证以下内容：
- [ ] 所有新增依赖已审计安全性
- [ ] 密码数据路径遵循加密流水线
- [ ] 未引入新的日志记录敏感数据的风险
- [ ] API 端点有适当的认证/授权
- [ ] 错误响应不暴露内部细节
- [ ] TypeScript strict 模式通过

## 文档索引

所有设计文档位于 `docs/` 目录。对架构有疑问时，先查阅文档再编码。