# Arcane 开发规范

## 1. 开发环境搭建

### 1.1 前置条件

- **Node.js** 22 及以上版本
- **pnpm** 9 及以上版本
- **Git** 最新稳定版

### 1.2 克隆与安装

```bash
# 克隆仓库
git clone https://github.com/your-org/arcane.git
cd arcane

# 安装依赖
pnpm install
```

### 1.3 环境变量配置

在项目根目录创建 `.env` 文件，参考 `.env.example` 进行配置：

```bash
cp .env.example .env
```

主要环境变量说明：

| 变量名 | 说明 | 示例 |
|--------|------|------|
| `DATABASE_URL` | 数据库连接字符串 | `postgresql://user:password@localhost:5432/arcane` |
| `JWT_SECRET` | JWT 签名密钥 | `openssl rand -hex 64` 生成 |
| `ENCRYPTION_KEY` | 主加密密钥 | 由密钥派生函数生成 |
| `PORT` | 服务端口 | `3000` |
| `NODE_ENV` | 运行环境 | `development` / `production` / `test` |

> **安全提醒**：`.env` 文件已加入 `.gitignore`，切勿将包含密钥的 `.env` 文件提交到版本库。

### 1.4 数据库迁移

```bash
# 运行所有待执行的迁移
pnpm db:migrate

# 回滚最近一次迁移
pnpm db:migrate:rollback

# 查看迁移状态
pnpm db:migrate:status

# 生成新的迁移文件
pnpm db:migrate:generate --name <迁移名称>
```

---

## 2. Git 工作流

### 2.1 分支命名规范

| 前缀 | 用途 | 示例 |
|------|------|------|
| `feature/` | 新功能开发 | `feature/biometric-auth` |
| `fix/` | Bug 修复 | `fix/vault-decrypt-error` |
| `chore/` | 杂项维护（依赖更新、配置调整等） | `chore/update-pnpm-lock` |
| `docs/` | 文档变更 | `docs/api-reference` |
| `refactor/` | 代码重构（无功能变更） | `refactor/crypto-utils` |
| `security/` | 安全相关修复 | `security/fix-sql-injection` |

### 2.2 Commit Message 规范

采用 [Conventional Commits](https://www.conventionalcommits.org/) 规范：

```
<type>: <简短描述>

[可选的详细描述]

[可选的脚注, 如 BREAKING CHANGE 或关联 Issue]
```

**允许的 type 值**：

| Type | 说明 |
|------|------|
| `feat` | 新功能 |
| `fix` | Bug 修复 |
| `docs` | 文档变更 |
| `chore` | 构建/工具/依赖变更 |
| `refactor` | 代码重构 |
| `test` | 测试相关 |
| `security` | 安全相关修复 |
| `perf` | 性能优化 |
| `style` | 代码格式（不影响逻辑） |
| `ci` | CI/CD 配置变更 |

**示例**：

```
feat: 添加生物特征认证支持

- 实现指纹识别验证
- 新增 BiometricAuthService
- 添加相关单元测试

Closes #123
```

```
security: 修复密钥派生函数中的时序攻击漏洞

使用恒定时间比较替换字符串比较，防止时序侧信道攻击。

BREAKING CHANGE: KdfService.verify() 方法签名已变更
```

### 2.3 PR 流程

1. 从 `main` 分支创建功能分支
2. 完成开发后提交 PR 到 `main`
3. PR 必须满足以下条件方可合并：
   - 至少一名团队成员完成 Code Review 并通过
   - 所有 CI 检查必须通过（lint、type-check、测试）
   - 与 `main` 分支无冲突（需先 `rebase`）
4. 合并方式：**Squash Merge**，将 PR 内所有提交压缩为一条干净的 commit

```bash
# 提交 PR 前 Rebase
git checkout main
git pull origin main
git checkout feature/xxx
git rebase main
git push --force-with-lease
```

---

## 3. Code Review 清单

### 3.1 安全性

- [ ] 密码学 API 使用是否正确（AES-256-GCM、Argon2id 等）
- [ ] 是否使用了已废弃的加密算法或协议
- [ ] 密钥/令牌/JWT Secret 是否硬编码在代码中
- [ ] 用户输入是否经过充分校验和净化
- [ ] 是否防范常见 Web 漏洞（XSS、CSRF、SQL 注入、命令注入）
- [ ] 敏感数据是否在日志中进行了脱敏处理
- [ ] 权限检查是否完备（认证 + 授权）

### 3.2 性能

- [ ] 是否存在 N+1 查询问题
- [ ] 数据库查询是否使用了合适的索引
- [ ] 大循环中是否有不必要的 I/O 操作
- [ ] 是否合理使用了缓存策略
- [ ] 是否存在内存泄漏风险（事件监听器未清理、闭包引用等）

### 3.3 测试

- [ ] 新功能是否有对应的单元测试
- [ ] 关键路径是否有集成测试覆盖
- [ ] 边界条件和异常路径是否有测试用例
- [ ] 测试用例是否独立、可重复、可预测
- [ ] 是否使用了有意义的测试数据（避免使用 `foo`、`bar` 等）

### 3.4 代码风格

- [ ] 代码是否遵循 ESLint 规则（零警告）
- [ ] 代码是否通过 Prettier 格式化
- [ ] 命名是否清晰、符合约定（变量名、函数名、文件名）
- [ ] 函数/方法是否保持单一职责
- [ ] 是否有不必要的注释（好的代码自解释）

---

## 4. CI/CD 流水线

### 4.1 流水线阶段

每次 PR 和 `main` 分支推送将触发以下流水线（按顺序执行）：

```
┌──────────┐    ┌───────────┐    ┌───────────┐    ┌──────────────────┐    ┌───────┐    ┌──────────────────┐
│ Lint     │───▶│ Type      │───▶│ Unit      │───▶│ Integration      │───▶│ Build │───▶│ Docker Build &   │
│ Check    │    │ Check     │    │ Tests     │    │ Tests            │    │       │    │ Push (main only) │
└──────────┘    └───────────┘    └───────────┘    └──────────────────┘    └───────┘    └──────────────────┘
```

| 阶段 | 命令 | 说明 |
|------|------|------|
| Lint Check | `pnpm lint` | ESLint 代码风格检查 |
| Type Check | `pnpm typecheck` | TypeScript 类型检查（strict 模式） |
| Unit Tests | `pnpm test` | 单元测试运行 |
| Integration Tests | `pnpm test:integration` | 集成测试（需测试数据库） |
| Build | `pnpm build` | 生产环境构建 |
| Docker Build & Push | `docker build && docker push` | 仅在 main 分支触发，构建并推送 Docker 镜像 |

### 4.2 本地模拟 CI

```bash
# 一键运行所有 CI 检查（Docker 阶段除外）
pnpm ci:check
```

---

## 5. 发布流程

### 5.1 语义化版本

项目严格遵循 [Semantic Versioning 2.0.0](https://semver.org/lang/zh-CN/)：

- **MAJOR**（主版本号）：不兼容的 API 修改
- **MINOR**（次版本号）：向下兼容的功能新增
- **PATCH**（修订号）：向下兼容的 Bug 修复

### 5.2 Changelog 生成

使用 [standard-version](https://github.com/conventional-changelog/standard-version) 或类似工具基于 Conventional Commits 自动生成：

```bash
pnpm release:changelog
```

Changelog 位于 `CHANGELOG.md`，每条记录包含：
- 版本号和发布日期
- 按类型分组的变更列表（Features、Bug Fixes、Security 等）
- 关联的 Issue/PR 链接

### 5.3 Tag 与 GitHub Release

```bash
# 1. 确保在 main 分支且无未提交变更
git checkout main && git status

# 2. 运行版本发布脚本（自动 bump 版本、生成 changelog、创建 tag）
pnpm release -- --release-as minor  # 或 major / patch

# 3. 推送 tag 到远程
git push --follow-tags origin main

# 4. 在 GitHub 上基于 tag 创建 Release
#    发布说明可从 CHANGELOG.md 中对应版本摘取
```

**Release 发布清单**：
- [ ] 版本号已通过 CI 验证
- [ ] `CHANGELOG.md` 已更新
- [ ] Docker 镜像已成功构建并推送
- [ ] 数据库迁移脚本已在预发布环境验证
- [ ] 安全扫描通过（`pnpm audit`）

---

## 6. 质量门禁

以下质量门禁为**强制要求**，任何一项未通过均不得合并代码：

| 门禁项 | 标准 | 检查方式 |
|--------|------|----------|
| TypeScript 类型检查 | strict 模式下零错误 | `pnpm typecheck` |
| ESLint | 零警告（0 warnings） | `pnpm lint` |
| 测试覆盖率 | ≥ 80%（行覆盖率） | `pnpm test --coverage` |
| 安全审计 | 无高危漏洞 | `pnpm audit --audit-level=high` |

> **说明**：
> - 测试覆盖率阈值在 `vitest.config.ts` 中配置
> - 极少数情况下，若确实无法覆盖某段代码，需在 PR 中明确说明理由并获得 Reviewer 批准后方可豁免

---

## 7. Monorepo 工具链

### 7.1 pnpm Workspaces

项目采用 pnpm workspaces 管理 Monorepo 结构：

```
arcane/
├── apps/
│   ├── server/          # 后端服务
│   ├── web/             # Web 前端
│   ├── desktop/         # 桌面端（Electron）
│   └── cli/             # CLI 工具
├── packages/
│   ├── shared/          # 共享类型、工具函数、常量
│   ├── crypto/          # 密码学核心库
│   └── db/              # 数据库 schema 与迁移
├── pnpm-workspace.yaml
├── package.json
└── pnpm-lock.yaml
```

### 7.2 共享包

`packages/shared` 是全局共享的基础包，包含：

- **类型定义**：DTO、接口、枚举
- **工具函数**：通用辅助函数
- **常量**：错误码、配置常量
- **验证规则**：Zod / class-validator schema

**使用方式**：

```json
// apps/server/package.json
{
  "dependencies": {
    "@arcane/shared": "workspace:*"
  }
}
```

### 7.3 常用命令

```bash
# 在所有 workspace 中运行命令
pnpm -r run build

# 仅对指定 workspace 运行
pnpm --filter @arcane/server run dev

# 为某个 workspace 添加依赖
pnpm --filter @arcane/web add axios
```

---

## 8. 推荐 VSCode 扩展与配置

### 8.1 推荐扩展

在 `.vscode/extensions.json` 中统一管理推荐扩展：

```json
{
  "recommendations": [
    "dbaeumer.vscode-eslint",
    "esbenp.prettier-vscode",
    "bradlc.vscode-tailwindcss",
    "ms-playwright.playwright",
    "vitest.explorer",
    "usernamehw.errorlens",
    "github.vscode-github-actions",
    "eamodio.gitlens",
    "prisma.prisma",
    "orta.vscode-jest",
    "ms-azuretools.vscode-docker",
    "editorconfig.editorconfig",
    "gruntfuggly.todo-tree",
    "aaron-bond.better-comments"
  ]
}
```

| 扩展 | 用途 |
|------|------|
| ESLint | 代码质量实时检查 |
| Prettier | 代码格式化 |
| Tailwind CSS IntelliSense | Tailwind 类名自动补全与提示 |
| Playwright Test | 端到端测试运行与调试 |
| Vitest Explorer | 测试用例可视化运行 |
| Error Lens | 内联显示错误和警告信息 |
| GitHub Actions | CI/CD 工作流语法高亮与校验 |
| GitLens | Git 增强（blame、历史可视化） |
| Prisma | Prisma Schema 语法高亮与格式化 |
| Docker | Dockerfile / Compose 语法支持 |
| EditorConfig | 统一编辑器基础配置 |
| Todo Tree | 快速定位 TODO / FIXME 标记 |
| Better Comments | 增强注释可读性 |

### 8.2 VSCode 设置

在 `.vscode/settings.json` 中统一项目级编辑器设置：

```json
{
  "editor.formatOnSave": true,
  "editor.codeActionsOnSave": {
    "source.fixAll.eslint": "explicit",
    "source.organizeImports": "explicit"
  },
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "typescript.tsdk": "node_modules/typescript/lib",
  "typescript.enablePromptUseWorkspaceTsdk": true,
  "files.associations": {
    ".env.example": "dotenv",
    ".env.*": "dotenv"
  },
  "[prisma]": {
    "editor.defaultFormatter": "Prisma.prisma"
  }
}
```

### 8.3 EditorConfig

根目录 `.editorconfig` 确保基础格式统一：

```ini
root = true

[*]
indent_style = space
indent_size = 2
end_of_line = lf
charset = utf-8
trim_trailing_whitespace = true
insert_final_newline = true

[*.md]
trim_trailing_whitespace = false
```