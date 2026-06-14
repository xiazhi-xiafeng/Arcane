/**
 * 完整集成测试：模拟用户登录并操作密码库的端到端流程
 * 使用 supertest 直接调用 Express app，覆盖 HTTP 层到 Service 层
 *
 * 运行: cd backend && pnpm test -- src/api-integration.test.ts
 */

import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import app from './index.js';
import { getDb } from './config/database.js';

// 确保数据库初始化
beforeAll(() => {
  getDb();
});

/** 生成唯一用户名 */
function uniqueName(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

describe('完整用户流程集成测试', () => {
  describe('1. 用户注册与登录', () => {
    it('注册新用户并获取 JWT', async () => {
      const username = uniqueName('e2e-register');
      console.log('[E2E] 注册: 开始 | username=%s', username);
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ username, masterPassword: 'E2eTest123!@#' });

      console.log('[E2E] 注册: 完成 | status=%d | username=%s | hasAccessToken=%s | hasRefreshToken=%s',
        res.status, username, !!res.body.data?.accessToken, !!res.body.data?.refreshToken);
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.refreshToken).toBeDefined();
    });

    it('使用正确密码登录', async () => {
      const username = uniqueName('e2e-login');
      const masterPassword = 'LoginE2e123!@#';

      console.log('[E2E] 登录: 先注册 | username=%s', username);
      // 先注册
      await request(app)
        .post('/api/v1/auth/register')
        .send({ username, masterPassword });

      console.log('[E2E] 登录: 提交登录 | username=%s', username);
      // 再登录
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ username, masterPassword });

      console.log('[E2E] 登录: 完成 | status=%d | username=%s | hasToken=%s', res.status, username, !!res.body.data?.accessToken);
      expect(res.status).toBe(200);
      expect(res.body.data.accessToken).toBeDefined();
    });

    it('错误密码登录失败', async () => {
      const username = uniqueName('e2e-wrongpwd');
      await request(app)
        .post('/api/v1/auth/register')
        .send({ username, masterPassword: 'Correct123!@#' });

      console.log('[E2E] 错误密码: 提交错误密码 | username=%s', username);
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ username, masterPassword: 'WrongPassword!@#' });

      console.log('[E2E] 错误密码: 结果 | status=%d | errorCode=%s', res.status, res.body.error?.code ?? res.body.message);
      expect(res.status).toBe(401);
    });

    it('获取当前用户信息', async () => {
      const username = uniqueName('e2e-me');
      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .send({ username, masterPassword: 'MeTest123!@#' });

      const token = regRes.body.data.accessToken;
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`);

      console.log('[E2E] 获取用户信息 | status=%d | username=%s', res.status, res.body.data?.username);
      expect(res.status).toBe(200);
      expect(res.body.data.username).toBe(username);
    });
  });

  describe('2. 密码项 CRUD', () => {
    let token: string;
    const masterPassword = 'VaultE2e123!@#';

    beforeAll(async () => {
      const username = uniqueName('e2e-vault');
      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .send({ username, masterPassword });
      token = regRes.body.data.accessToken;
    });

    it('创建密码项', async () => {
      console.log('[E2E] 创建密码项: 开始 | title=E2E测试网站');
      const res = await request(app)
        .post('/api/v1/vault/items')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'E2E测试网站',
          username: 'e2e_user',
          password: 'SecretPass123!',
          url: 'https://e2e.example.com',
          notes: '集成测试备注',
          tags: ['e2e', '测试'],
          masterPassword,
        });

      console.log('[E2E] 创建密码项: 完成 | status=%d | itemId=%s', res.status, res.body.data?.id);
      expect(res.status).toBe(201);
      expect(res.body.data.id).toBeDefined();
    });

    it('列出密码项', async () => {
      const res = await request(app)
        .get('/api/v1/vault/items')
        .set('Authorization', `Bearer ${token}`)
        .query({ limit: 50 });

      console.log('[E2E] 列出密码项 | status=%d | count=%d', res.status, res.body.data?.items?.length);
      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
    });

    it('获取单个密码项（解密）', async () => {
      // 先创建
      console.log('[E2E] 解密: 先创建密码项');
      const createRes = await request(app)
        .post('/api/v1/vault/items')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: '解密测试项',
          password: 'DecryptMe456!',
          masterPassword,
        });

      const itemId = createRes.body.data.id;
      console.log('[E2E] 解密: 创建完成 | itemId=%s', itemId);

      // 再获取（解密）
      const res = await request(app)
        .get(`/api/v1/vault/items/${itemId}`)
        .set('Authorization', `Bearer ${token}`)
        .query({ masterPassword });

      console.log('[E2E] 解密: 完成 | status=%d | title=%s | passwordMatch=%s',
        res.status, res.body.data?.title, res.body.data?.password === 'DecryptMe456!');
      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe('解密测试项');
      expect(res.body.data.password).toBe('DecryptMe456!');
    });

    it('更新密码项', async () => {
      // 创建
      console.log('[E2E] 更新: 先创建密码项');
      const createRes = await request(app)
        .post('/api/v1/vault/items')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: '更新前标题',
          password: 'OldPass789!',
          masterPassword,
        });

      const itemId = createRes.body.data.id;
      console.log('[E2E] 更新: 创建完成 | itemId=%s', itemId);

      // 更新
      const res = await request(app)
        .put(`/api/v1/vault/items/${itemId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: '更新后标题',
          password: 'NewPass012!',
          masterPassword,
        });

      console.log('[E2E] 更新: 完成 | status=%d | itemId=%s', res.status, itemId);
      expect(res.status).toBe(200);

      // 验证更新结果
      const getRes = await request(app)
        .get(`/api/v1/vault/items/${itemId}`)
        .set('Authorization', `Bearer ${token}`)
        .query({ masterPassword });

      console.log('[E2E] 更新: 验证 | title=%s | passwordMatch=%s', getRes.body.data?.title, getRes.body.data?.password === 'NewPass012!');
      expect(getRes.body.data.title).toBe('更新后标题');
      expect(getRes.body.data.password).toBe('NewPass012!');
    });

    it('删除密码项', async () => {
      // 创建
      console.log('[E2E] 删除: 先创建密码项');
      const createRes = await request(app)
        .post('/api/v1/vault/items')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: '待删除项',
          password: 'Delete345!',
          masterPassword,
        });

      const itemId = createRes.body.data.id;
      console.log('[E2E] 删除: 创建完成 | itemId=%s', itemId);

      // 删除
      const res = await request(app)
        .delete(`/api/v1/vault/items/${itemId}`)
        .set('Authorization', `Bearer ${token}`);

      console.log('[E2E] 删除: 完成 | status=%d | itemId=%s', res.status, itemId);
      expect(res.status).toBe(200);

      // 验证删除后获取不到
      const getRes = await request(app)
        .get(`/api/v1/vault/items/${itemId}`)
        .set('Authorization', `Bearer ${token}`)
        .query({ masterPassword });

      console.log('[E2E] 删除: 验证已删除 | getStatus=%d', getRes.status);
      expect(getRes.status).toBe(404);
    });

    it('未认证请求被拒绝', async () => {
      const res = await request(app)
        .get('/api/v1/vault/items')
        .query({ limit: 10 });

      console.log('[E2E] 未认证请求 | status=%d', res.status);
      expect(res.status).toBe(401);
    });
  });

  describe('3. 组织与密码库权限', () => {
    let ownerToken: string;
    let memberToken: string;
    let outsiderToken: string;
    const ownerPwd = 'OrgOwner123!@#';
    const memberPwd = 'OrgMember123!@#';
    const outsiderPwd = 'OrgOutsider123!@#';
    let orgId: string;
    let vaultId: string;

    beforeAll(async () => {
      // 注册三个用户
      const ownerRes = await request(app)
        .post('/api/v1/auth/register')
        .send({ username: uniqueName('e2e-org-owner'), masterPassword: ownerPwd });
      ownerToken = ownerRes.body.data.accessToken;

      const memberRes = await request(app)
        .post('/api/v1/auth/register')
        .send({ username: uniqueName('e2e-org-member'), masterPassword: memberPwd });
      memberToken = memberRes.body.data.accessToken;

      const outsiderRes = await request(app)
        .post('/api/v1/auth/register')
        .send({ username: uniqueName('e2e-org-outsider'), masterPassword: outsiderPwd });
      outsiderToken = outsiderRes.body.data.accessToken;
    });

    it('创建组织', async () => {
      console.log('[E2E] 组织: 创建组织 | name=E2E测试组织');
      const res = await request(app)
        .post('/api/v1/org')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'E2E测试组织', description: '集成测试组织' });

      console.log('[E2E] 组织: 创建完成 | status=%d | orgId=%s', res.status, res.body.data?.id);
      expect(res.status).toBe(201);
      orgId = res.body.data.id;
    });

    it('邀请成员加入组织', async () => {
      // 获取 member 的 userId
      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${memberToken}`);

      const memberId = meRes.body.data.id;
      console.log('[E2E] 组织: 邀请成员 | orgId=%s | memberId=%s | role=member', orgId, memberId);

      const res = await request(app)
        .post(`/api/v1/org/${orgId}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: memberId, role: 'member' });

      console.log('[E2E] 组织: 邀请完成 | status=%d | memberId=%s', res.status, memberId);
      expect([200, 201]).toContain(res.status);
    });

    it('创建组织密码库', async () => {
      console.log('[E2E] 密码库: 创建 | orgId=%s | name=E2E组织密码库', orgId);
      const res = await request(app)
        .post('/api/v1/org/vaults')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ orgId, name: 'E2E组织密码库' });

      console.log('[E2E] 密码库: 创建完成 | status=%d | vaultId=%s', res.status, res.body.data?.id);
      expect(res.status).toBe(201);
      vaultId = res.body.data.id;
    });

    it('owner 可以在密码库中创建密码项', async () => {
      console.log('[E2E] 权限: owner创建库内项 | vaultId=%s', vaultId);
      const res = await request(app)
        .post('/api/v1/vault/items')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          title: '组织密码项',
          password: 'OrgItem123!',
          vaultId,
          masterPassword: ownerPwd,
        });

      console.log('[E2E] 权限: owner创建完成 | status=%d | itemId=%s', res.status, res.body.data?.id);
      expect(res.status).toBe(201);
    });

    it('普通成员无密码库权限时不能创建密码项', async () => {
      console.log('[E2E] 权限: member无权限尝试创建 | vaultId=%s', vaultId);
      const res = await request(app)
        .post('/api/v1/vault/items')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          title: '非法创建',
          password: 'NoPerm123!',
          vaultId,
          masterPassword: memberPwd,
        });

      console.log('[E2E] 权限: member被拒绝 | status=%d | errorCode=%s', res.status, res.body.error?.code ?? res.body.message);
      expect(res.status).toBe(403);
    });

    it('授予成员 view 权限后可以查看但不能编辑', async () => {
      // 获取 member 的 userId
      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${memberToken}`);
      const memberId = meRes.body.data.id;

      // 授予 view 权限
      console.log('[E2E] 权限: 授予view | vaultId=%s | memberId=%s', vaultId, memberId);
      const grantRes = await request(app)
        .post(`/api/v1/org/vaults/${vaultId}/permissions`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: memberId, permission: 'view' });

      console.log('[E2E] 权限: 授予view完成 | status=%d', grantRes.status);
      expect(grantRes.status).toBe(200);

      // 列出密码库项（应该可以）
      console.log('[E2E] 权限: viewer尝试列出库内项 | vaultId=%s', vaultId);
      const listRes = await request(app)
        .get('/api/v1/vault/items')
        .set('Authorization', `Bearer ${memberToken}`)
        .query({ vaultId, limit: 50 });

      console.log('[E2E] 权限: viewer列出成功 | status=%d | count=%d', listRes.status, listRes.body.data?.items?.length);
      expect(listRes.status).toBe(200);

      // 创建密码项（应该失败）
      console.log('[E2E] 权限: viewer尝试创建(应拒绝) | vaultId=%s', vaultId);
      const createRes = await request(app)
        .post('/api/v1/vault/items')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          title: 'Viewer尝试创建',
          password: 'NoEdit123!',
          vaultId,
          masterPassword: memberPwd,
        });

      console.log('[E2E] 权限: viewer创建被拒绝 | status=%d | errorCode=%s', createRes.status, createRes.body.error?.code ?? createRes.body.message);
      expect(createRes.status).toBe(403);
    });

    it('升级为 edit 权限后可以创建密码项', async () => {
      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${memberToken}`);
      const memberId = meRes.body.data.id;

      // 升级为 edit 权限
      console.log('[E2E] 权限: 升级为edit | vaultId=%s | memberId=%s', vaultId, memberId);
      await request(app)
        .post(`/api/v1/org/vaults/${vaultId}/permissions`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: memberId, permission: 'edit' });

      // 现在可以创建
      console.log('[E2E] 权限: editor尝试创建 | vaultId=%s', vaultId);
      const res = await request(app)
        .post('/api/v1/vault/items')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          title: 'Editor创建的项',
          password: 'EditorCan123!',
          vaultId,
          masterPassword: memberPwd,
        });

      console.log('[E2E] 权限: editor创建成功 | status=%d | itemId=%s', res.status, res.body.data?.id);
      expect(res.status).toBe(201);
    });

    it('外部用户无法访问组织密码库', async () => {
      console.log('[E2E] 权限: 外部用户尝试访问 | vaultId=%s', vaultId);
      const res = await request(app)
        .get('/api/v1/vault/items')
        .set('Authorization', `Bearer ${outsiderToken}`)
        .query({ vaultId, limit: 50 });

      console.log('[E2E] 权限: 外部用户被拒绝 | status=%d | errorCode=%s', res.status, res.body.error?.code ?? res.body.message);
      expect(res.status).toBe(403);
    });

    it('删除密码库需要 manage 权限', async () => {
      // member 只有 edit 权限，不能删除
      console.log('[E2E] 权限: editor尝试删除密码库(应拒绝) | vaultId=%s', vaultId);
      const delRes = await request(app)
        .delete(`/api/v1/org/vaults/${vaultId}`)
        .set('Authorization', `Bearer ${memberToken}`);

      console.log('[E2E] 权限: editor删除被拒绝 | status=%d', delRes.status);
      expect(delRes.status).toBe(403);

      // owner 可以删除
      console.log('[E2E] 权限: owner删除密码库 | vaultId=%s', vaultId);
      const ownerDelRes = await request(app)
        .delete(`/api/v1/org/vaults/${vaultId}`)
        .set('Authorization', `Bearer ${ownerToken}`);

      console.log('[E2E] 权限: owner删除成功 | status=%d', ownerDelRes.status);
      expect(ownerDelRes.status).toBe(200);
    });
  });

  describe('4. 文件夹管理', () => {
    let token: string;

    beforeAll(async () => {
      const username = uniqueName('e2e-folder');
      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .send({ username, masterPassword: 'FolderE2e123!@#' });
      token = regRes.body.data.accessToken;
    });

    it('创建文件夹', async () => {
      const res = await request(app)
        .post('/api/v1/folders')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'E2E工作文件夹' });

      console.log('[E2E] 创建文件夹 | status=%d | folderId=%s', res.status, res.body.data?.id);
      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe('E2E工作文件夹');
    });

    it('列出文件夹', async () => {
      const res = await request(app)
        .get('/api/v1/folders')
        .set('Authorization', `Bearer ${token}`);

      console.log('[E2E] 列出文件夹 | status=%d | count=%d', res.status, res.body.data?.length);
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('5. 审计日志', () => {
    let token: string;

    beforeAll(async () => {
      const username = uniqueName('e2e-audit');
      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .send({ username, masterPassword: 'AuditE2e123!@#' });
      token = regRes.body.data.accessToken;
    });

    it('查询审计日志', async () => {
      // 先执行一些操作产生日志
      await request(app)
        .post('/api/v1/vault/items')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: '审计测试项',
          password: 'AuditItem123!',
          masterPassword: 'AuditE2e123!@#',
        });

      const res = await request(app)
        .get('/api/v1/audit')
        .set('Authorization', `Bearer ${token}`)
        .query({ page: 1, limit: 10 });

      console.log('[E2E] 审计日志 | status=%d | count=%d', res.status, res.body.data?.entries?.length);
      expect(res.status).toBe(200);
      expect(res.body.data.entries.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('6. 密码项搜索与标签', () => {
    let token: string;
    const masterPassword = 'SearchE2e123!@#';

    beforeAll(async () => {
      const username = uniqueName('e2e-search');
      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .send({ username, masterPassword });
      token = regRes.body.data.accessToken;

      // 创建多个密码项
      await request(app)
        .post('/api/v1/vault/items')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'GitHub账号',
          password: 'GitHub123!',
          url: 'https://github.com',
          tags: ['开发', '代码'],
          masterPassword,
        });

      await request(app)
        .post('/api/v1/vault/items')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Gmail邮箱',
          password: 'Gmail456!',
          url: 'https://mail.google.com',
          tags: ['邮件', '个人'],
          masterPassword,
        });
    });

    it('按标签筛选密码项', async () => {
      const res = await request(app)
        .get('/api/v1/vault/items')
        .set('Authorization', `Bearer ${token}`)
        .query({ tag: '开发', limit: 50 });

      console.log('[E2E] 标签筛选 | status=%d | tag=开发 | count=%d', res.status, res.body.data?.items?.length);
      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items.some((i: { tags?: string[] }) => i.tags?.includes('开发'))).toBe(true);
    });

    it('获取所有标签', async () => {
      const res = await request(app)
        .get('/api/v1/vault/tags')
        .set('Authorization', `Bearer ${token}`);

      console.log('[E2E] 获取标签 | status=%d | count=%d', res.status, res.body.data?.length);
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('7. Token 刷新与过期', () => {
    it('使用 refreshToken 获取新 accessToken', async () => {
      const username = uniqueName('e2e-refresh');
      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .send({ username, masterPassword: 'RefreshE2e123!@#' });

      const { refreshToken } = regRes.body.data;

      // 使用 refreshToken 获取新 token
      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken });

      console.log('[E2E] 刷新Token | status=%d | hasNewToken=%s', res.status, !!res.body.data?.accessToken);
      expect(res.status).toBe(200);
      expect(res.body.data.accessToken).toBeDefined();
    });

    it('无效 Token 被拒绝', async () => {
      const res = await request(app)
        .get('/api/v1/vault/items')
        .set('Authorization', 'Bearer invalid-token-here')
        .query({ limit: 10 });

      console.log('[E2E] 无效Token | status=%d', res.status);
      expect(res.status).toBe(401);
    });
  });
});
