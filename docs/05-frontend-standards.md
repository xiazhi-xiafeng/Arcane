# Arcane 前端编码规范

---

## 1. 总则

### 1.1 核心原则

| 原则 | 说明 |
|------|------|
| **TypeScript 严格模式** | 所有 `.ts` / `.tsx` 文件必须在 `tsconfig.json` 中开启 `strict: true`，禁止关闭或放宽任何严格检查子项 |
| **仅函数组件** | 所有 UI 组件必须为函数组件（Function Component），禁止使用 Class Component |
| **Hooks 优先于 HOC** | 复用逻辑一律使用自定义 Hook，禁止新增高阶组件（HOC）；存量 HOC 应在迭代中逐步迁移为 Hook |
| **不可变数据** | 状态更新始终返回新对象/数组，禁止直接修改原状态 |
| **声明式优先** | 优先使用声明式范式描述 UI 与副作用，避免命令式 DOM 操作 |

### 1.2 代码质量门禁

- ESLint（`@typescript-eslint` 规则集）零告警方可提交
- Prettier 统一格式化，提交前通过 `lint-staged` + `husky` 自动执行
- 所有提交需通过 CI 中的类型检查与单元测试

---

## 2. 项目约定

### 2.1 文件命名

| 类型 | 命名规则 | 示例 |
|------|----------|------|
| 组件文件 | **PascalCase** | `PasswordList.tsx`、`VaultCard.tsx`、`MasterPasswordDialog.tsx` |
| 工具函数 | **camelCase** | `encryption.ts`、`clipboard.ts`、`formatters.ts` |
| 自定义 Hook | **camelCase**，以 `use` 开头 | `useAuth.ts`、`useVault.ts`、`useAutoLock.ts` |
| 服务层 | **camelCase** | `apiClient.ts`、`cryptoService.ts`、`syncService.ts` |
| 类型定义 | **camelCase** | `vault.ts`、`auth.ts`、`common.ts` |
| 测试文件 | **camelCase**，以 `.test` 或 `.spec` 结尾 | `PasswordList.test.tsx`、`useAuth.test.ts` |
| 样式文件 | 与对应组件同名 | `PasswordList.module.css`、`VaultCard.module.css` |

### 2.2 目录命名

| 类型 | 命名规则 | 示例 |
|------|----------|------|
| 功能目录 | **小写+连字符 (kebab-case)** | `password-generator/`、`master-password/` |
| 共享模块目录 | **camelCase** | `hooks/`、`utils/`、`services/`、`stores/` |

### 2.3 导入顺序

导入语句按以下顺序分组，组间用空行分隔，组内按字母序排列：

```typescript
// 1. React 核心
import React, { useState, useCallback, useEffect } from 'react';

// 2. 第三方库
import { Box, Button, TextField, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { shallow } from 'zustand/shallow';

// 3. 内部绝对路径
import { useAuthStore } from '@/stores/authStore';
import { PasswordItem } from '@/components/PasswordItem';
import { encryptData } from '@/services/cryptoService';
import type { VaultEntry, VaultEntryDTO } from '@/types/vault';

// 4. 内部相对路径
import { useVaultContext } from '../hooks/useVaultContext';
import { formatDate } from '../utils/formatters';

// 5. 样式
import styles from './PasswordList.module.css';
```

> 路径别名：`@/` 映射到 `src/`，由 `tsconfig.json` 的 `paths` 和 Vite 的 `resolve.alias` 共同配置。

---

## 3. 组件规范

### 3.1 导出方式

一律使用**命名导出**，禁止默认导出：

```typescript
// ✅ 正确
export const PasswordList: React.FC<PasswordListProps> = ({ entries, onSelect }) => {
  // ...
};

// ❌ 错误
export default function PasswordList({ entries, onSelect }: PasswordListProps) {
  // ...
}
```

### 3.2 Props 类型命名

Props 类型命名规则为 `组件名 + Props`：

```typescript
// ✅ 正确
export interface PasswordListProps {
  entries: VaultEntry[];
  onSelect: (id: string) => void;
}
```

```typescript
// ✅ 优先使用 type（符合总则）
export type PasswordListProps = {
  entries: VaultEntry[];
  onSelect: (id: string) => void;
};

// ⚠️ 仅在需要声明合并（augmentation）时使用 interface
```

### 3.3 组件规模与职责

| 约束 | 数值 / 说明 |
|------|------------|
| 最大行数 | **300 行**（含 JSX、逻辑、类型），超过须拆分子组件或提取 Hook |
| 最大 Props 数量 | **8 个**，超过考虑组合或 Context |
| 单一职责 | 每个组件只负责一件事：展示 / 容器 / 布局 / 输入 |

拆分信号：
- 组件内出现多个 `useState` 或 `useEffect` 关注点不同 → 提取自定义 Hook
- JSX 中出现重复的列表项或区块 → 提取子组件
- 单个 `useEffect` 依赖数组超过 3 项 → 重新评估逻辑设计

### 3.4 React.memo 使用指南

以下场景**必须**使用 `React.memo`：

- 列表项组件（`PasswordItem`、`FolderItem` 等）
- 在大量数据渲染场景下的叶子组件
- Props 为复杂对象且父组件频繁重渲染的组件

```typescript
export const PasswordItem: React.FC<PasswordItemProps> = React.memo(
  ({ entry, isSelected, onSelect }) => {
    // ...
  }
);
PasswordItem.displayName = 'PasswordItem';
```

以下场景**不应**使用 `React.memo`：

- Props 变化频率与渲染频率一致（无收益）
- 组件内部的 `children` 导致 memo 比较始终失败
- 轻量组件，比较开销大于渲染开销

---

## 4. 状态管理

### 4.1 Zustand Store 约定

Arcane 使用 Zustand 作为全局状态管理方案，所有 Store 遵循以下约定：

```typescript
// stores/authStore.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// 1. 类型定义 — Store 状态
export type AuthState = {
  isAuthenticated: boolean;
  sessionToken: string | null;
  userDisplayName: string | null;
};

// 2. 类型定义 — Store 操作
export type AuthActions = {
  login: (token: string, displayName: string) => void;
  logout: () => void;
  refreshToken: () => Promise<void>;
};

// 3. 组合类型
export type AuthStore = AuthState & AuthActions;

// 4. 创建 Store
export const useAuthStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      // 初始状态
      isAuthenticated: false,
      sessionToken: null,
      userDisplayName: null,

      // 操作
      login: (token, displayName) =>
        set({ isAuthenticated: true, sessionToken: token, userDisplayName: displayName }),

      logout: () =>
        set({ isAuthenticated: false, sessionToken: null, userDisplayName: null }),

      refreshToken: async () => {
        // ...
      },
    }),
    {
      name: 'arcane-auth', // localStorage key
      partialize: (state) => ({
        // 仅持久化安全字段，会话 token 不持久化到磁盘
        userDisplayName: state.userDisplayName,
      }),
    }
  )
);
```

**Store 命名规范**：
- Hook 名称：`use[Domain]Store`（如 `useAuthStore`、`useVaultStore`）
- 文件名：`[domain]Store.ts`（如 `authStore.ts`、`vaultStore.ts`）
- localStorage key：`arcane-[domain]`（如 `arcane-auth`、`arcane-settings`）

### 4.2 局部状态 vs 全局状态

| 场景 | 方案 |
|------|------|
| 表单输入值、开关状态、弹窗可见性（仅当前组件关心） | **`useState`** — 局部状态 |
| 跨兄弟组件共享、需持久化 | **Zustand Store** — 全局状态 |
| 跨深层嵌套组件传递、且不想逐层 props drilling | **React Context** — 作用域状态 |
| URL 参数（筛选、分页、当前选中项） | **URL search params** (`useSearchParams`) |

**决断流程**：

```
是否只有一个组件使用？
  ├─ 是 → useState
  └─ 否 → 是否跨路由 / 需要持久化？
           ├─ 是 → Zustand Store
           └─ 否 → React Context
```

### 4.3 派生状态（Derived State）

派生状态不应存入 Store，而应在组件内或 Selector 中计算：

```typescript
// ✅ 正确 — 在 selector 中派生
export const useFilteredEntries = (searchTerm: string) =>
  useVaultStore((state) =>
    state.entries.filter((entry) =>
      entry.title.toLowerCase().includes(searchTerm.toLowerCase())
    )
  );

// ✅ 正确 — 组件内派生
export const VaultStats: React.FC = () => {
  const entries = useVaultStore((s) => s.entries);
  const weakPasswordCount = useMemo(
    () => entries.filter((e) => e.passwordStrength === 'weak').length,
    [entries]
  );
  // ...
};

// ❌ 错误 — 将派生数据存入 Store
// set({ filteredEntries: entries.filter(...) })
```

---

## 5. 样式规范

### 5.1 样式方案决策树

```
是否为全局主题变量（调色板、字体、圆角）？
  ├─ 是 → MUI createTheme
  └─ 否 → 是否为一次性/简单覆盖（≤ 3 条规则）？
           ├─ 是 → MUI sx prop
           └─ 否 → CSS Modules (.module.css)
```

### 5.2 MUI sx Prop

适用于一次性、简单覆盖样式（≤ 3 规则）：

```tsx
<TextField
  sx={{
    mb: 2,
    '& .MuiOutlinedInput-root': { borderRadius: 2 },
  }}
  label="搜索"
/>
```

禁止使用内联 `style` 属性（`style={{ ... }}`），全部使用 `sx`。

### 5.3 MUI createTheme

在 `src/theme.ts` 中定义全局主题，覆盖 MUI 默认值：

```typescript
// src/theme.ts
import { createTheme } from '@mui/material/styles';

const arcaneTheme = createTheme({
  palette: {
    primary: { main: '#1A73E8' },
    secondary: { main: '#34A853' },
    error: { main: '#EA4335' },
    background: { default: '#F8F9FA', paper: '#FFFFFF' },
  },
  typography: {
    fontFamily: '"Inter", "Roboto", "Helvetica Neue", Arial, sans-serif',
    h1: { fontSize: '2rem', fontWeight: 700 },
    body1: { fontSize: '0.875rem' },
  },
  shape: { borderRadius: 8 },
  spacing: 8, // 基础单位 8px
});

export default arcaneTheme;
```

### 5.4 CSS Modules

适用于复杂自定义样式（动画、复杂布局、非 MUI 组件）：

```css
/* PasswordStrengthMeter.module.css */
.meter {
  display: flex;
  gap: 4px;
  height: 6px;
  border-radius: 3px;
  overflow: hidden;
}

.segment {
  flex: 1;
  transition: background-color 0.3s ease;
}

.segmentWeak { background-color: #ea4335; }
.segmentFair { background-color: #fbbc04; }
.segmentStrong { background-color: #34a853; }
```

```tsx
import styles from './PasswordStrengthMeter.module.css';

export const PasswordStrengthMeter: React.FC<{ strength: 'weak' | 'fair' | 'strong' }> = ({
  strength,
}) => (
  <div className={styles.meter}>
    <div className={`${styles.segment} ${styles[`segment${capitalize(strength)}`]}`} />
    {/* ... */}
  </div>
);
```

### 5.5 设计令牌 (Design Tokens)

所有颜色、间距、字体、圆角必须来源于主题或 CSS 变量，禁止硬编码"魔法数字"：

```css
/* globals.css — 设计令牌层 */
:root {
  /* 颜色 */
  --color-primary: #1a73e8;
  --color-primary-hover: #1557b0;
  --color-danger: #ea4335;
  --color-success: #34a853;
  --color-warning: #fbbc04;
  --color-text-primary: #202124;
  --color-text-secondary: #5f6368;
  --color-border: #dadce0;
  --color-bg-surface: #ffffff;
  --color-bg-page: #f8f9fa;

  /* 间距 (基于 4px 网格) */
  --space-xs: 4px;
  --space-sm: 8px;
  --space-md: 16px;
  --space-lg: 24px;
  --space-xl: 32px;
  --space-2xl: 48px;

  /* 排版 */
  --font-family: 'Inter', 'Roboto', sans-serif;
  --font-size-xs: 0.75rem;
  --font-size-sm: 0.875rem;
  --font-size-md: 1rem;
  --font-size-lg: 1.25rem;
  --font-size-xl: 1.5rem;

  /* 圆角 */
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 16px;
  --radius-full: 9999px;
}
```

---

## 6. TypeScript 规范

### 6.1 严格模式

`tsconfig.json` 必须包含以下配置且不可降级：

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "exactOptionalPropertyTypes": false
  }
}
```

### 6.2 禁用 any

`any` 类型全面禁用（ESLint: `@typescript-eslint/no-explicit-any: error`）：

```typescript
// ❌ 禁止
const parseResponse = (data: any): VaultEntry[] => { /* ... */ }

// ✅ 使用 unknown
const parseResponse = (data: unknown): VaultEntry[] => {
  if (!isVaultEntryArray(data)) {
    throw new TypeError('Invalid vault data');
  }
  return data;
};

// ✅ 确实无法确定类型时使用 unknown + 类型守卫
const safeJsonParse = (raw: string): unknown => {
  try { return JSON.parse(raw); } catch { return null; }
};
```

### 6.3 Props 类型：type vs interface

```typescript
// ✅ 首选 — type（符合 1.1 总则）
export type VaultCardProps = {
  entry: VaultEntry;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onCopy: (id: string) => Promise<void>;
};

// ⚠️ 仅在需要 declaration merging 时使用 interface
// （如扩展第三方库类型）
```

### 6.4 严格空值检查

```typescript
// ✅ 使用可选链和空值合并
const displayName = user?.profile?.displayName ?? '未知用户';

// ✅ 类型守卫缩窄
if (vaultEntry !== null && vaultEntry !== undefined) {
  // vaultEntry 在此作用域内类型为 VaultEntry（非空）
  decryptEntry(vaultEntry);
}

// ❌ 禁止非空断言（除极少数已通过类型守卫验证的场景）
// const name = user.profile!.displayName;
```

### 6.5 泛型模式

可复用组件/函数应使用泛型提升类型安全：

```typescript
// 泛型列表组件
export type SelectableListProps<T> = {
  items: T[];
  renderItem: (item: T, index: number) => React.ReactNode;
  getKey: (item: T) => string;
  selectedKey?: string;
  onSelect: (item: T) => void;
};

export const SelectableList = <T,>({
  items,
  renderItem,
  getKey,
  selectedKey,
  onSelect,
}: SelectableListProps<T>) => {
  // ...
};

// 泛型 Hook
export const useLocalStorage = <T,>(key: string, initialValue: T): [T, (value: T) => void] => {
  // ...
};
```

---

## 7. 测试规范

### 7.1 测试技术栈

| 工具 | 用途 |
|------|------|
| **Vitest** | 测试运行器、断言库 |
| **@testing-library/react** | 组件渲染与交互测试 |
| **@testing-library/user-event** | 模拟用户交互 |
| **@testing-library/jest-dom** | DOM 状态断言扩展 |
| **msw** (Mock Service Worker) | API Mock |

### 7.2 覆盖率要求

| 指标 | 最低要求 |
|------|----------|
| Statements | **80%** |
| Branches | **80%** |
| Functions | **80%** |
| Lines | **80%** |

关键模块（加密、认证、主密码处理）要求 **90%** 以上。

### 7.3 测试文件组织

```
src/
├── components/
│   ├── PasswordList/
│   │   ├── PasswordList.tsx
│   │   ├── PasswordList.module.css
│   │   └── PasswordList.test.tsx     ← 与组件同目录
│   └── ...
├── hooks/
│   ├── useAuth.ts
│   └── useAuth.test.ts               ← 与 Hook 同目录
└── utils/
    ├── encryption.ts
    └── encryption.test.ts            ← 与工具函数同目录
```

### 7.4 测试用例编写原则

```typescript
// PasswordList.test.tsx
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { PasswordList } from './PasswordList';

describe('PasswordList', () => {
  const mockEntries = [
    { id: '1', title: 'GitHub', username: 'dev@example.com', url: 'https://github.com' },
    { id: '2', title: 'Google', username: 'dev@example.com', url: 'https://google.com' },
  ];

  it('应渲染所有密码条目', () => {
    render(<PasswordList entries={mockEntries} onSelect={vi.fn()} />);
    expect(screen.getByText('GitHub')).toBeInTheDocument();
    expect(screen.getByText('Google')).toBeInTheDocument();
  });

  it('点击条目时应触发 onSelect 回调', async () => {
    const onSelect = vi.fn();
    render(<PasswordList entries={mockEntries} onSelect={onSelect} />);
    await userEvent.click(screen.getByText('GitHub'));
    expect(onSelect).toHaveBeenCalledWith('1');
  });

  it('空列表时应显示空状态提示', () => {
    render(<PasswordList entries={[]} onSelect={vi.fn()} />);
    expect(screen.getByText(/暂无密码/)).toBeInTheDocument();
  });
});
```

---

## 8. 性能规范

### 8.1 懒加载与代码分割

路由级别懒加载（`React.lazy` + `Suspense`）：

```typescript
// src/router.tsx
import React, { Suspense, lazy } from 'react';
import { Routes, Route } from 'react-router-dom';
import { LoadingFallback } from '@/components/LoadingFallback';

const VaultPage = lazy(() => import('@/pages/VaultPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const PasswordGeneratorPage = lazy(() => import('@/pages/PasswordGeneratorPage'));

export const AppRouter: React.FC = () => (
  <Suspense fallback={<LoadingFallback />}>
    <Routes>
      <Route path="/vault" element={<VaultPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="/generator" element={<PasswordGeneratorPage />} />
    </Routes>
  </Suspense>
);
```

### 8.2 useMemo / useCallback 使用指南

| 场景 | 推荐做法 |
|------|----------|
| 复杂计算（排序、过滤大数组、加密） | **`useMemo`** |
| 传递给 `React.memo` 子组件的回调 | **`useCallback`** |
| 简单的算术运算、字符串拼接 | **不需要** — 开销大于收益 |
| 作为 `useEffect` 依赖的回调 | **`useCallback`**（稳定性保证） |

```typescript
// ✅ 合理使用
export const VaultFilteredList: React.FC<{ entries: VaultEntry[]; search: string }> = ({
  entries,
  search,
}) => {
  const filtered = useMemo(
    () => entries.filter((e) => e.title.toLowerCase().includes(search.toLowerCase())),
    [entries, search]
  );

  const handleSelect = useCallback(
    (id: string) => {
      analytics.track('entry_selected', { id });
      navigator.clipboard.writeText(entries.find((e) => e.id === id)?.password ?? '');
    },
    [entries]
  );

  return filtered.map((entry) => (
    <PasswordItem key={entry.id} entry={entry} onSelect={handleSelect} />
  ));
};
```

### 8.3 列表虚拟化

超过 **100 条**数据的列表必须使用虚拟滚动：

```typescript
import { FixedSizeList as List } from 'react-window';

// 虚拟化列表项渲染
export const VirtualPasswordList: React.FC<{ entries: VaultEntry[] }> = ({ entries }) => (
  <List
    height={600}
    itemCount={entries.length}
    itemSize={64}
    width="100%"
  >
    {({ index, style }) => (
      <div style={style}>
        <PasswordItem entry={entries[index]!} />
      </div>
    )}
  </List>
);
```

---

## 9. 无障碍 (Accessibility)

### 9.1 ARIA 标签

所有交互元素必须提供可访问标签：

```typescript
// ✅ 输入框关联标签
<TextField
  id="master-password"
  label="主密码"
  aria-label="输入主密码以解锁保险库"
  inputProps={{ 'aria-required': true }}
/>

// ✅ 图标按钮
<IconButton
  aria-label="复制密码到剪贴板"
  onClick={handleCopy}
>
  <ContentCopyIcon />
</IconButton>

// ✅ 列表
<ul role="listbox" aria-label="密码条目列表">
  {entries.map((entry) => (
    <li key={entry.id} role="option" aria-selected={entry.id === selectedId}>
      {entry.title}
    </li>
  ))}
</ul>
```

### 9.2 键盘导航

| 要求 | 实现方式 |
|------|----------|
| Tab 键焦点顺序符合视觉顺序 | 合理布局 DOM 结构，必要时使用 `tabIndex={0}` / `tabIndex={-1}` |
| 列表项支持 ↑↓ 键导航 | 实现 `onKeyDown` 处理 ArrowUp/ArrowDown |
| Enter/Space 激活按钮和链接 | 使用原生 `<button>` / `<a>` 元素自动获得，自定义组件需手动处理 |
| Escape 关闭弹窗/菜单 | 对话框组件统一处理 `onKeyDown` 中的 Escape |
| 模态框焦点锁定 | 使用 Focus Trap 模式，Tab 在弹窗内循环 |

```typescript
// 键盘导航 hook 示例
export const useListKeyboardNav = (
  itemCount: number,
  onSelect: (index: number) => void
) => {
  const [focusIndex, setFocusIndex] = useState(-1);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setFocusIndex((prev) => Math.min(prev + 1, itemCount - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setFocusIndex((prev) => Math.max(prev - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (focusIndex >= 0) onSelect(focusIndex);
        break;
    }
  };

  return { focusIndex, handleKeyDown };
};
```

### 9.3 颜色对比度

- 正文文本与背景对比度不低于 **4.5:1**（WCAG AA）
- 大号文本（≥18px 粗体 / ≥24px）对比度不低于 **3:1**
- UI 组件（边框、图标）对比度不低于 **3:1**
- 禁止仅用颜色传达信息（如红色/绿色表示密码强度），必须辅以文本或图标

---

## 10. 安全规范

### 10.1 主密码处理

```typescript
// ❌ 绝对禁止 — 将主密码存入 React 状态或全局 Store
// const [masterPassword, setMasterPassword] = useState('');
// useAuthStore.setState({ masterPassword });

// ✅ 正确 — 主密码仅在派生密钥后立即从内存中清除
export const unlockVault = async (masterPassword: string): Promise<VaultEntry[]> => {
  try {
    // 1. 派生加密密钥（Argon2id / PBKDF2）
    const derivedKey = await deriveKey(masterPassword, storedSalt);

    // 2. 用派生密钥解密保险库数据
    const vaultData = await decryptVault(derivedKey, encryptedVault);

    // 3. 立即从内存清除派生密钥
    crypto.subtle.exportKey('raw', derivedKey).then((raw) => {
      new Uint8Array(raw).fill(0);
    });

    return vaultData;
  } finally {
    // 4. 确保即使异常也能清除
    // masterPassword 字符串参数由调用方负责清除
  }
};
```

**安全原则**：
- 主密码**绝不**出现在 Zustand Store、Context、localStorage 中
- 派生密钥使用完毕后立即通过 `.fill(0)` 清除
- 使用 `crypto.subtle`（Web Crypto API）替代第三方加密库

### 10.2 敏感数据清除

组件卸载时必须清除所有敏感数据：

```typescript
export const useSessionCleanup = () => {
  useEffect(() => {
    return () => {
      // 组件卸载时清除所有明文敏感数据
      clearClipboard();
      clearDecryptedCache();
    };
  }, []);
};

// 全局页面卸载清理
window.addEventListener('beforeunload', () => {
  clearDecryptedCache();
});
```

### 10.3 自动完成禁用

所有敏感输入字段必须禁用浏览器自动完成：

```typescript
<TextField
  name="master-password"
  type="password"
  label="主密码"
  autoComplete="off"                    // 标准属性
  inputProps={{
    autoComplete: 'new-password',        // 额外防御层
    'data-lpignore': 'true',             // LastPass 忽略
    'data-1p-ignore': 'true',            // 1Password 忽略
  }}
/>
```

对以下字段**必须**设置 `autoComplete="off"`：
- 主密码输入
- 新密码生成/确认
- 密钥/种子短语输入
- 任何包含密码的编辑字段

### 10.4 其他安全措施

| 措施 | 说明 |
|------|------|
| **内容安全策略 (CSP)** | 禁止 `eval()`、内联脚本，限制脚本来源 |
| **XSS 防护** | React 默认转义 JSX 输出，使用 `dangerouslySetInnerHTML` 须经过 DOMPurify 净化 |
| **HTTPS 强制** | 生产环境全站 HTTPS，HSTS 头部 |
| **无日志原则** | 前端日志不记录任何明文密码、密钥、token |
| **剪贴板清理** | 复制密码后 30 秒自动清除剪贴板 |

```typescript
export const copyToClipboard = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);

    // 30 秒后自动清除剪贴板
    setTimeout(async () => {
      try {
        const current = await navigator.clipboard.readText();
        if (current === text) {
          await navigator.clipboard.writeText('');
        }
      } catch {
        // 静默失败：部分浏览器不允许无用户手势时读取剪贴板
      }
    }, 30_000);
  } catch (error) {
    console.error('复制失败');
  }
};
```

---

## 附录 A：ESLint 关键规则

```javascript
// .eslintrc 关键配置
rules: {
  // TypeScript
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/strict-boolean-expressions': 'error',
  '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],

  // React
  'react/react-in-jsx-scope': 'off', // React 17+ JSX transform
  'react/prop-types': 'off', // TypeScript 代替 PropTypes
  'react/display-name': 'error',
  'react-hooks/rules-of-hooks': 'error',
  'react-hooks/exhaustive-deps': 'warn',

  // Security
  'no-eval': 'error',
  'no-implied-eval': 'error',

  // General
  'no-console': ['warn', { allow: ['error'] }],
  'prefer-const': 'error',
  'no-var': 'error',
},
```

## 附录 B：VS Code 推荐设置

```json
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.codeActionsOnSave": {
    "source.fixAll.eslint": "explicit"
  },
  "typescript.tsdk": "node_modules/typescript/lib",
  "typescript.enablePromptUseWorkspaceTsdk": true
}
```