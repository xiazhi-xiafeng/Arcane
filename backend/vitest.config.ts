import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // 串行运行测试文件，避免 SQLite 数据库锁冲突
    fileParallelism: false,
    // 全局设置测试环境变量
    setupFiles: ['./src/test-setup.ts'],
    env: {
      JWT_ACCESS_SECRET: 'test-access-secret-for-unit-tests',
      JWT_REFRESH_SECRET: 'test-refresh-secret-for-unit-tests',
    },
  },
});
