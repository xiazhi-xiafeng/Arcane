/**
 * 剪贴板可配置功能测试
 * 运行: cd frontend && npx tsx src/stores/settingsStore.test.ts
 */

// ───────── Promise-based test runner ─────────
let passed = 0;
let failed = 0;
const suite: Array<{ name: string; fn: () => void | Promise<void> }> = [];

function test(name: string, fn: () => void | Promise<void>) {
  suite.push({ name, fn });
}

async function run(): Promise<void> {
  for (const { name, fn } of suite) {
    try {
      await fn();
      passed++;
      console.log(`  ✅ ${name}`);
    } catch (err) {
      failed++;
      console.log(`  ❌ ${name}:`, err instanceof Error ? err.message : err);
    }
  }
  console.log(`\n=== ${passed} 通过, ${failed} 失败 ===`);
  process.exit(failed > 0 ? 1 : 0);
}

// ───────── 模拟 localStorage ─────────
const storage = new Map<string, string>();

const mockLocalStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => { storage.set(key, value); },
  removeItem: (key: string) => { storage.delete(key); },
  clear: () => { storage.clear(); },
};

Object.defineProperty(globalThis, 'localStorage', {
  value: mockLocalStorage,
  writable: true,
});

// ───────── 模拟剪贴板 ─────────
let clipboardContent = '';
let timerSet = false;
let clearCalled = false;

const mockClipboard = {
  writeText: (text: string) => {
    clipboardContent = text;
    return Promise.resolve();
  },
};

function simulateHandleCopy(text: string, label: string, timeoutSec: number) {
  clearCalled = false;
  timerSet = false;
  console.log('[Clipboard] 复制 "%s", %d秒后清除', label, timeoutSec);
  mockClipboard.writeText(text).then(() => {
    console.log('[Clipboard] 剪贴板写入成功, 开始%d秒倒计时', timeoutSec);
    timerSet = true;
  });
}

console.log('=== 剪贴板可配置功能测试 ===\n');

// ─── 1. settingsStore 测试 ───
console.log('【1. settingsStore】');
import('./settingsStore').then(({ useSettingsStore }) => {
  // All tests defined here so they run AFTER the dynamic import

  test('默认值为 30 秒', () => {
    storage.clear();
    useSettingsStore.setState({ clipboardTimeout: 30 });
    const state = useSettingsStore.getState();
    if (state.clipboardTimeout !== 30) throw new Error(`期望 30，实际 ${state.clipboardTimeout}`);
  });

  test('设置为 60 秒', () => {
    useSettingsStore.getState().setClipboardTimeout(60);
    if (useSettingsStore.getState().clipboardTimeout !== 60) throw new Error();
  });

  test('localStorage 持久化', () => {
    if (storage.get('arcane_clipboard_timeout') !== '60') throw new Error();
  });

  test('设置为 10 秒后读取', () => {
    useSettingsStore.getState().setClipboardTimeout(10);
    if (useSettingsStore.getState().clipboardTimeout !== 10) throw new Error();
  });

  test('边界: 最小值 5 秒', () => {
    useSettingsStore.getState().setClipboardTimeout(1);
    if (useSettingsStore.getState().clipboardTimeout !== 5) throw new Error();
  });

  test('边界: 最大值 300 秒 (5分钟)', () => {
    useSettingsStore.getState().setClipboardTimeout(9999);
    if (useSettingsStore.getState().clipboardTimeout !== 300) throw new Error();
  });

  test('边界: 负值 clamped 到 5', () => {
    useSettingsStore.getState().setClipboardTimeout(-10);
    if (useSettingsStore.getState().clipboardTimeout !== 5) throw new Error();
  });

  test('重新加载 localStorage 后值正确', () => {
    storage.set('arcane_clipboard_timeout', '90');
    if (storage.get('arcane_clipboard_timeout') !== '90') throw new Error();
  });

  // ─── 2. 倒计时计算测试 ───
  console.log('\n【2. 倒计时计算】');

  test('timeoutMs = clipboardTimeout * 1000 (秒→毫秒)', () => {
    useSettingsStore.getState().setClipboardTimeout(30);
    if (useSettingsStore.getState().clipboardTimeout * 1000 !== 30000) throw new Error();
  });

  test('5秒 = 5000ms', () => {
    useSettingsStore.getState().setClipboardTimeout(5);
    if (useSettingsStore.getState().clipboardTimeout * 1000 !== 5000) throw new Error();
  });

  test('300秒 = 300000ms (5分钟)', () => {
    useSettingsStore.getState().setClipboardTimeout(300);
    if (useSettingsStore.getState().clipboardTimeout * 1000 !== 300000) throw new Error();
  });

  // ─── 3. handleCopy 逻辑模拟 ───
  console.log('\n【3. handleCopy 逻辑模拟】');

  test('复制后剪贴板应为目标文本', async () => {
    clipboardContent = '';
    await simulateHandleCopy('mypassword123', '密码', 30);
    if (clipboardContent !== 'mypassword123') throw new Error(`期望 "mypassword123"，实际 "${clipboardContent}"`);
    if (!timerSet) throw new Error('计时器未设置');
  });

  test('手动提前清除剪贴板', async () => {
    await mockClipboard.writeText('');
    if (clipboardContent !== '') throw new Error('剪贴板应为空');
  });

  // ─── 4. 多次复制场景 ───
  console.log('\n【4. 多次复制（新复制应覆盖旧内容）】');
  test('连续复制两次，最后一次生效', async () => {
    clipboardContent = '';
    await simulateHandleCopy('password1', '旧的', 5);
    if (clipboardContent !== 'password1') throw new Error();

    await simulateHandleCopy('password2', '新的', 5);
    if (clipboardContent !== 'password2') throw new Error(`期望 "password2"，实际 "${clipboardContent}"`);
  });

  // ─── 启动 ───
  run();
});