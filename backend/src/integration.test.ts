import { describe, it, expect, beforeAll } from 'vitest';
import { authService } from './services/auth.service.js';
import { vaultService } from './services/vault.service.js';
import { folderService } from './services/folder.service.js';
import { auditService } from './services/audit.service.js';
import { getDb } from './config/database.js';

// 确保数据库初始化
beforeAll(() => {
  getDb();
});

/** 生成唯一用户名 */
function uniqueName(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

describe('Auth 集成测试', () => {
  it('注册新用户', async () => {
    const result = await authService.register({
      username: uniqueName('testuser'),
      masterPassword: 'TestPassword123!@',
      passwordHint: 'test hint',
    });

    expect(result.userId).toBeDefined();
    expect(result.userId.length).toBeGreaterThan(0);
    expect(result.requires2FA).toBe(false);
  });

  it('注册后可登录', async () => {
    const username = uniqueName('logintest');
    const reg = await authService.register({
      username,
      masterPassword: 'LoginTest123!@',
    });

    const login = await authService.login(username, 'LoginTest123!@');
    expect(login.userId).toBe(reg.userId);
    expect(login.requires2FA).toBe(false);
  });

  it('错误密码登录失败', async () => {
    const username = uniqueName('wrongpwdtest');
    await authService.register({
      username,
      masterPassword: 'WrongPwdTest123!@',
    });

    await expect(authService.login(username, 'WrongPassword!@')).rejects.toThrow('AUTH_INVALID_PASSWORD');
  });

  it('不存在的用户登录失败', async () => {
    await expect(authService.login('nonexistent-user', 'AnyPassword123!@')).rejects.toThrow('AUTH_INVALID_PASSWORD');
  });
});

describe('Vault 集成测试', () => {
  const masterPassword = 'VaultTest123!@#';
  let userId: string;

  beforeAll(async () => {
    const reg = await authService.register({ username: uniqueName('vaulttest'), masterPassword });
    userId = reg.userId;
  });

  it('创建密码项', async () => {
    const result = await vaultService.create(userId, masterPassword, {
      title: '测试网站',
      username: 'testuser',
      password: 'MySecretPass123!',
      url: 'https://example.com',
      notes: '测试备注',
      tags: ['测试', '重要'],
    });

    expect(result.id).toBeDefined();
  });

  it('列出密码项', async () => {
    await vaultService.create(userId, masterPassword, {
      title: '第二个网站',
      password: 'AnotherPass456!',
    });

    const result = await vaultService.list(userId, {});
    expect(result.items.length).toBeGreaterThanOrEqual(2);
    expect(result.total).toBeGreaterThanOrEqual(2);
  });

  it('解密密码项', async () => {
    const created = await vaultService.create(userId, masterPassword, {
      title: '解密测试',
      username: 'decrypt_user',
      password: 'DecryptMe789!',
    });

    const decrypted = await vaultService.getDecrypted(created.id, userId, masterPassword);
    expect(decrypted.title).toBe('解密测试');
    expect(decrypted.password).toBe('DecryptMe789!');
  });

  it('错误密码解密失败', async () => {
    const created = await vaultService.create(userId, masterPassword, {
      title: '错误密码测试',
      password: 'SomePass111!',
    });

    await expect(vaultService.getDecrypted(created.id, userId, 'WrongPassword123!')).rejects.toThrow('VAULT_DECRYPT_FAILED');
  });

  it('更新密码项', async () => {
    const created = await vaultService.create(userId, masterPassword, {
      title: '更新前标题',
      password: 'OldPass222!',
    });

    await vaultService.update(created.id, userId, masterPassword, {
      title: '更新后标题',
      password: 'NewPass333!',
    });

    const decrypted = await vaultService.getDecrypted(created.id, userId, masterPassword);
    expect(decrypted.title).toBe('更新后标题');
    expect(decrypted.password).toBe('NewPass333!');
  });

  it('删除密码项（软删除）', async () => {
    const created = await vaultService.create(userId, masterPassword, {
      title: '待删除项',
      password: 'DeleteMe444!',
    });

    await vaultService.delete(created.id, userId);

    const result = await vaultService.list(userId, {});
    expect(result.items.find((i) => i.id === created.id)).toBeUndefined();
  });

  it('带过期日期创建密码项', async () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const created = await vaultService.create(userId, masterPassword, {
      title: '有过期日期的项',
      password: 'Expiring555!',
      expiresAt: futureDate,
    });

    const decrypted = await vaultService.getDecrypted(created.id, userId, masterPassword);
    expect(decrypted.expiresAt).toBe(futureDate);
  });

  it('查询过期提醒', async () => {
    const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await vaultService.create(userId, masterPassword, {
      title: '已过期项',
      password: 'Expired666!',
      expiresAt: pastDate,
    });

    const expiring = await vaultService.getExpiring(userId, 30);
    expect(expiring.length).toBeGreaterThanOrEqual(1);
    expect(expiring.some((e) => e.daysLeft <= 0)).toBe(true);
  });
});

describe('Folder 集成测试', () => {
  let userId: string;

  beforeAll(async () => {
    const reg = await authService.register({ username: uniqueName('foldertest'), masterPassword: 'FolderTest123!@' });
    userId = reg.userId;
  });

  it('创建文件夹', async () => {
    const folder = await folderService.create(userId, { name: '工作' });
    expect(folder.name).toBe('工作');
    expect(folder.itemCount).toBe(0);
  });

  it('列出文件夹', async () => {
    await folderService.create(userId, { name: '个人' });
    const folders = await folderService.list(userId);
    expect(folders.length).toBeGreaterThanOrEqual(2);
  });

  it('更新文件夹', async () => {
    const folder = await folderService.create(userId, { name: '待修改' });
    const updated = await folderService.update(folder.id, userId, { name: '已修改', color: '#ff0000' });
    expect(updated.name).toBe('已修改');
    expect(updated.color).toBe('#ff0000');
  });

  it('删除文件夹', async () => {
    const folder = await folderService.create(userId, { name: '待删除' });
    await folderService.delete(folder.id, userId);
    const folders = await folderService.list(userId);
    expect(folders.find((f) => f.id === folder.id)).toBeUndefined();
  });
});

describe('Audit 集成测试', () => {
  let userId: string;

  beforeAll(async () => {
    const reg = await authService.register({ username: uniqueName('audittest'), masterPassword: 'AuditTest123!@' });
    userId = reg.userId;
  });

  it('记录审计日志', async () => {
    await auditService.log(userId, 'LOGIN', {
      ipAddress: '127.0.0.1',
      userAgent: 'TestAgent/1.0',
    });
  });

  it('查询审计日志', async () => {
    await auditService.log(userId, 'CREATE_ITEM', {
      resourceType: 'vault_item',
      resourceId: 'test-item-id',
      ipAddress: '192.168.1.1',
    });

    const result = await auditService.list(userId, { page: 1, limit: 10 });
    expect(result.entries.length).toBeGreaterThanOrEqual(2);
    expect(result.total).toBeGreaterThanOrEqual(2);
  });

  it('审计日志分页', async () => {
    // 添加多条日志
    for (let i = 0; i < 5; i++) {
      await auditService.log(userId, 'TEST_ACTION', { ipAddress: `10.0.0.${i}` });
    }

    const page1 = await auditService.list(userId, { page: 1, limit: 3 });
    const page2 = await auditService.list(userId, { page: 2, limit: 3 });

    expect(page1.entries.length).toBe(3);
    expect(page2.entries.length).toBeGreaterThanOrEqual(1);
    expect(page1.entries[0].id).not.toBe(page2.entries[0]?.id);
  });
});
