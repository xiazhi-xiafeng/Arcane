// 测试环境变量 — 在所有测试 import 之前设置
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-for-integration-tests';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-for-integration-tests';
process.env.VAULT_KEY_ENCRYPTION_KEY = process.env.VAULT_KEY_ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
