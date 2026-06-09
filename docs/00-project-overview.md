# 项目概述

## 1. 项目基本信息

| 属性 | 说明 |
|------|------|
| **项目名称** | Arcane（奥术） |
| **项目类型** | 全栈 Web 应用 |
| **项目定位** | 基于五层加密与零知识架构的密码管理器 |
| **目标用户** | 需要安全密码管理的个人用户与小型团队 |
| **开发阶段** | 第一阶段 MVP |

---

## 2. 项目描述

Arcane（奥术）是一款全栈 Web 密码管理器，采用五层加密体系（Argon2id → AES-256-GCM → Serpent-256 → HMAC-SHA512 → Shamir 秘密共享）与零知识架构，确保服务端在任何时刻均无法获取用户的明文密码数据。所有加密与解密操作均在客户端完成，服务端仅存储密文，从根本上杜绝数据泄露风险。

---

## 3. 核心功能

### 3.1 密码保险库（Password Vault）

| 功能 | 描述 |
|------|------|
| 创建条目 | 支持添加网站、应用、备注等类型的密码条目 |
| 读取条目 | 支持按分类、标签、关键词搜索与浏览 |
| 更新条目 | 支持修改密码、URL、备注等字段 |
| 删除条目 | 支持软删除与回收站恢复机制 |

### 3.2 密码生成器（Password Generator）

- 可配置长度、字符集（大小写字母、数字、特殊符号）
- 支持生成易读密码（排除混淆字符，如 `0/O`、`1/l`）
- 支持生成密码短语（Passphrase）

### 3.3 密码强度检测器（Password Strength Checker）

- 基于熵值（Entropy）计算的强度评估
- 实时反馈密码强度等级（弱 / 中 / 强 / 极强）
- 检测常见弱密码与已泄露密码（通过 k-anonymity 模型对接 HIBP API）

### 3.4 TOTP 双因素认证（2FA）

- 内置基于时间的一次性密码（TOTP）生成器
- 支持标准 TOTP URI 导入与二维码扫描
- 与密码条目关联，自动填充 6 位动态验证码

### 3.5 加密导出与导入

- 支持加密格式导出（JSON / CSV）
- 导出文件使用独立密钥加密，不依赖主密码
- 支持从其他密码管理器（如 Bitwarden、1Password）导入

### 3.6 剪贴板自动清除

- 复制密码后倒计时自动清除剪贴板
- 可配置清除延时（默认 30 秒）
- 防止敏感信息残留在剪贴板中

### 3.7 审计日志（Audit Log）

- 记录所有关键操作（登录、创建、修改、删除、导出）
- 支持按时间范围与操作类型筛选
- 日志数据加密存储，防止篡改

---

## 4. 目标用户

| 用户类型 | 典型场景 |
|----------|----------|
| **个人用户** | 管理个人网站登录凭证、银行卡信息、安全笔记 |
| **小型团队** | 共享团队公共账号、管理服务器凭证、分配访问权限 |

---

## 5. 项目范围与阶段规划

### 5.1 第一阶段：MVP（最小可行产品）

| 模块 | 内容 |
|------|------|
| 用户认证 | 注册、登录、主密码（Master Password）设置与密钥派生 |
| 密码保险库 | 条目的创建、读取、更新、删除（CRUD） |
| 加密引擎 | 五层加密核心实现（Argon2id / AES-256-GCM / Serpent-256 / HMAC-SHA512 / Shamir SS） |
| 密码生成器 | 基础密码生成与强度检测 |
| 剪贴板管理 | 自动清除与配置 |
| 审计日志 | 基础操作日志记录 |

### 5.2 第二阶段：团队共享

| 模块 | 内容 |
|------|------|
| 组织管理 | 创建团队、邀请成员、角色分配 |
| 共享保险库 | 基于 Shamir 秘密共享的团队密码共享 |
| 权限控制 | 基于角色的访问控制（RBAC），读/写/管理三级权限 |
| 审批流程 | 敏感操作（如查看共享密码、导出）的管理员审批 |

### 5.3 第三阶段：浏览器扩展

| 模块 | 内容 |
|------|------|
| 浏览器扩展 | Chrome / Firefox / Edge 扩展 |
| 自动填充 | 表单自动识别与凭据填充 |
| 自动捕获 | 新登录凭据自动提示保存 |
| 跨端同步 | 与 Web 端实时同步 |

---

## 6. 术语表

| 术语 | 英文 | 定义 |
|------|------|------|
| **主密码** | Master Password | 用户设定的唯一密码，用于派生所有加密密钥。主密码不在服务端存储，丢失后无法恢复。 |
| **零知识架构** | Zero-Knowledge Architecture | 一种安全架构设计，服务端对用户数据一无所知。所有加密/解密操作在客户端完成，服务端仅存储密文。 |
| **Argon2id** | Argon2id | 内存硬性密钥派生函数（KDF），2015 年密码哈希竞赛冠军，抗 GPU/ASIC 暴力破解。 |
| **AES-256-GCM** | AES-256-GCM | 高级加密标准 256 位密钥，Galois/Counter Mode 模式，同时提供机密性与完整性认证。 |
| **Serpent-256** | Serpent-256 | 一种 256 位分组密码，AES 竞赛亚军，采用保守的 SPN（代换-置换网络）结构，安全边际更高。 |
| **HMAC-SHA512** | HMAC-SHA512 | 基于 SHA-512 哈希函数的消息认证码，用于验证数据完整性与真实性。 |
| **Shamir 秘密共享** | Shamir's Secret Sharing（SSS） | 将密钥拆分为多个分片，必须收集到阈值数量的分片才能恢复原始密钥。任意少于阈值的分片不会泄露任何信息。 |
| **TOTP** | Time-based One-Time Password | 基于时间的一次性密码算法（RFC 6238），基于共享密钥与当前时间戳生成 6-8 位动态验证码。 |
| **RBAC** | Role-Based Access Control | 基于角色的访问控制，将权限与角色关联，用户通过角色获得相应权限。 |
| **k-anonymity** | k-Anonymity | 一种隐私保护模型，确保查询结果最少包含 k 条记录，防止通过精确查询推断个体信息。 |
| **熵值** | Entropy | 信息论中衡量密码随机性的指标，以比特（bit）为单位，熵值越高密码越难被暴力破解。 |

---

## 7. 技术架构概述

（详见 [01-architecture-tech-stack](./01-architecture-tech-stack.md)）

- **前端**：React / TypeScript / Tailwind CSS
- **后端**：Node.js / NestJS / TypeScript
- **数据库**：PostgreSQL（主数据） + Redis（会话与缓存）
- **加密**：libsodium-wrappers / Web Crypto API
- **部署**：Docker / Docker Compose

---

## 8. 参考文献

| 编号 | 文献 |
|------|------|
| [1] | Biryukov, A., Dinu, D., & Khovratovich, D. (2016). *Argon2: New Generation of Memory-Hard Functions for Password Hashing and Other Applications*. IEEE European Symposium on Security and Privacy. |
| [2] | NIST. (2001). *FIPS PUB 197: Advanced Encryption Standard (AES)*. |
| [3] | Anderson, R., Biham, E., & Knudsen, L. (1998). *Serpent: A Proposal for the Advanced Encryption Standard*. AES Proposal. |
| [4] | Krawczyk, H., Bellare, M., & Canetti, R. (1997). *RFC 2104: HMAC: Keyed-Hashing for Message Authentication*. |
| [5] | Shamir, A. (1979). *How to Share a Secret*. Communications of the ACM, 22(11), 612–613. |
| [6] | M'Raihi, D., et al. (2011). *RFC 6238: TOTP: Time-Based One-Time Password Algorithm*. |
| [7] | Sweeney, L. (2002). *k-Anonymity: A Model for Protecting Privacy*. International Journal of Uncertainty, Fuzziness and Knowledge-Based Systems, 10(5), 557–570. |
| [8] | OWASP Foundation. (2024). *Password Storage Cheat Sheet*. https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html |
| [9] | libsodium. (2024). *libsodium Documentation*. https://doc.libsodium.org/ |

---

> **文档版本**：v1.0  
> **最后更新**：2026-06-09  
> **维护者**：Arcane 项目组