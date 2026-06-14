/**
 * VaultService 单元测试
 * 专注测试密码库权限体系和密码项 CRUD 权限逻辑
 *
 * 运行: cd backend && pnpm test
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { OrgService } from './org.service.js';
import { VaultService } from './vault.service.js';
import { getDb } from '../config/database.js';
import * as schema from '../models/schema.js';

const MASTER_PASSWORD = 'TestMasterPwd123!@#';

/** 创建测试用户并返回 userId */
function createTestUser(db: ReturnType<typeof getDb>, username: string): string {
  const id = `user-${username}-${Date.now()}`;
  const now = new Date().toISOString();
  db.insert(schema.users).values({
    id,
    username,
    role: 'user',
    masterPasswordHash: 'test-hash',
    masterPasswordSalt: 'test-salt',
    shamirShards: '[]',
    createdAt: now,
    updatedAt: now,
  }).run();
  return id;
}

describe('VaultService - 个人密码项', () => {
  const vaultService = new VaultService();
  let db: ReturnType<typeof getDb>;

  beforeAll(() => {
    db = getDb();
  });

  it('创建个人密码项（无 vaultId）', async () => {
    const userId = createTestUser(db, `personal-create-${Date.now()}`);
    const result = await vaultService.create(userId, MASTER_PASSWORD, {
      title: '个人密码项',
      username: 'testuser',
      password: 'MySecret123!',
      url: 'https://example.com',
      notes: '备注',
      tags: ['测试'],
    });

    expect(result.id).toBeDefined();
  });

  it('列出个人密码项', async () => {
    const userId = createTestUser(db, `personal-list-${Date.now()}`);
    await vaultService.create(userId, MASTER_PASSWORD, { title: '项1', password: 'pass1' });
    await vaultService.create(userId, MASTER_PASSWORD, { title: '项2', password: 'pass2' });

    const result = await vaultService.list(userId, {});
    expect(result.items.length).toBeGreaterThanOrEqual(2);
  });

  it('解密个人密码项', async () => {
    const userId = createTestUser(db, `personal-decrypt-${Date.now()}`);
    const created = await vaultService.create(userId, MASTER_PASSWORD, {
      title: '解密测试',
      username: 'decrypt_user',
      password: 'DecryptMe789!',
    });

    const decrypted = await vaultService.getDecrypted(created.id, userId, MASTER_PASSWORD);
    expect(decrypted.title).toBe('解密测试');
    expect(decrypted.password).toBe('DecryptMe789!');
    expect(decrypted.username).toBe('decrypt_user');
  });

  it('非所有者无法访问个人密码项', async () => {
    const owner = createTestUser(db, `personal-owner-${Date.now()}`);
    const other = createTestUser(db, `personal-other-${Date.now()}`);

    const created = await vaultService.create(owner, MASTER_PASSWORD, {
      title: '私有项',
      password: 'Private123!',
    });

    await expect(vaultService.getDecrypted(created.id, other, MASTER_PASSWORD)).rejects.toThrow('VAULT_NOT_FOUND');
  });

  it('更新个人密码项', async () => {
    const userId = createTestUser(db, `personal-update-${Date.now()}`);
    const created = await vaultService.create(userId, MASTER_PASSWORD, {
      title: '旧标题',
      password: 'OldPass123!',
    });

    await vaultService.update(created.id, userId, MASTER_PASSWORD, {
      title: '新标题',
      password: 'NewPass456!',
    });

    const decrypted = await vaultService.getDecrypted(created.id, userId, MASTER_PASSWORD);
    expect(decrypted.title).toBe('新标题');
    expect(decrypted.password).toBe('NewPass456!');
  });

  it('删除个人密码项（软删除）', async () => {
    const userId = createTestUser(db, `personal-delete-${Date.now()}`);
    const created = await vaultService.create(userId, MASTER_PASSWORD, {
      title: '待删除',
      password: 'Delete123!',
    });

    await vaultService.delete(created.id, userId);

    await expect(vaultService.getDecrypted(created.id, userId, MASTER_PASSWORD)).rejects.toThrow('VAULT_NOT_FOUND');
  });

  it('非所有者无法删除个人密码项', async () => {
    const owner = createTestUser(db, `personal-del-owner-${Date.now()}`);
    const other = createTestUser(db, `personal-del-other-${Date.now()}`);

    const created = await vaultService.create(owner, MASTER_PASSWORD, {
      title: '受保护的项',
      password: 'Protected123!',
    });

    await expect(vaultService.delete(created.id, other)).rejects.toThrow('VAULT_NOT_FOUND');
  });
});

describe('VaultService - 密码库内密码项', () => {
  const vaultService = new VaultService();
  const orgService = new OrgService();
  let db: ReturnType<typeof getDb>;

  beforeAll(() => {
    db = getDb();
  });

  it('在密码库中创建密码项需要 edit 权限', async () => {
    const owner = createTestUser(db, `vault-create-owner-${Date.now()}`);
    const viewer = createTestUser(db, `vault-create-viewer-${Date.now()}`);
    const editor = createTestUser(db, `vault-create-editor-${Date.now()}`);

    const vault = await orgService.createVault(null, owner, '测试密码库');
    await orgService.grantVaultPermission(vault.id, owner, viewer, 'view');
    await orgService.grantVaultPermission(vault.id, owner, editor, 'edit');

    console.log('[TEST] create: owner创建密码库项 | vaultId=%s | ownerId=%s', vault.id, owner);
    // owner 可以创建
    const r1 = await vaultService.create(owner, MASTER_PASSWORD, {
      title: 'Owner创建', password: 'pass1', vaultId: vault.id,
    });
    expect(r1.id).toBeDefined();

    console.log('[TEST] create: editor创建密码库项 | vaultId=%s | editorId=%s', vault.id, editor);
    // editor 可以创建
    const r2 = await vaultService.create(editor, MASTER_PASSWORD, {
      title: 'Editor创建', password: 'pass2', vaultId: vault.id,
    });
    expect(r2.id).toBeDefined();

    console.log('[TEST] create: viewer尝试创建密码库项(应拒绝) | vaultId=%s | viewerId=%s', vault.id, viewer);
    // viewer 不能创建
    await expect(vaultService.create(viewer, MASTER_PASSWORD, {
      title: 'Viewer创建', password: 'pass3', vaultId: vault.id,
    })).rejects.toThrow('VAULT_PERMISSION_DENIED');
    console.log('[TEST] create: viewer权限拒绝正确 | 错误码=VAULT_PERMISSION_DENIED');
  });

  it('查看密码库内密码项需要 view 权限', async () => {
    const owner = createTestUser(db, `vault-view-owner-${Date.now()}`);
    const viewer = createTestUser(db, `vault-view-viewer-${Date.now()}`);
    const outsider = createTestUser(db, `vault-view-outsider-${Date.now()}`);

    const vault = await orgService.createVault(null, owner, '查看测试库');
    await orgService.grantVaultPermission(vault.id, owner, viewer, 'view');

    const created = await vaultService.create(owner, MASTER_PASSWORD, {
      title: '库内项', password: 'pass1', vaultId: vault.id,
    });

    console.log('[TEST] getDecrypted: viewer查看密码库项 | itemId=%s | viewerId=%s', created.id, viewer);
    // viewer 可以查看
    const decrypted = await vaultService.getDecrypted(created.id, viewer, MASTER_PASSWORD);
    expect(decrypted.title).toBe('库内项');

    console.log('[TEST] getDecrypted: outsider尝试查看(应拒绝) | itemId=%s | outsiderId=%s', created.id, outsider);
    // outsider 不能查看（无密码库权限）
    await expect(vaultService.getDecrypted(created.id, outsider, MASTER_PASSWORD)).rejects.toThrow('VAULT_PERMISSION_DENIED');
    console.log('[TEST] getDecrypted: outsider权限拒绝正确 | 错误码=VAULT_PERMISSION_DENIED');
  });

  it('更新密码库内密码项需要 edit 权限', async () => {
    const owner = createTestUser(db, `vault-edit-owner-${Date.now()}`);
    const viewer = createTestUser(db, `vault-edit-viewer-${Date.now()}`);
    const editor = createTestUser(db, `vault-edit-editor-${Date.now()}`);

    const vault = await orgService.createVault(null, owner, '编辑测试库');
    await orgService.grantVaultPermission(vault.id, owner, viewer, 'view');
    await orgService.grantVaultPermission(vault.id, owner, editor, 'edit');

    const created = await vaultService.create(owner, MASTER_PASSWORD, {
      title: '待更新', password: 'pass1', vaultId: vault.id,
    });

    // editor 可以更新
    await vaultService.update(created.id, editor, MASTER_PASSWORD, { title: '已更新' });

    // viewer 不能更新
    await expect(vaultService.update(created.id, viewer, MASTER_PASSWORD, { title: '非法更新' })).rejects.toThrow('VAULT_PERMISSION_DENIED');
  });

  it('删除密码库内密码项需要 manage 权限', async () => {
    const owner = createTestUser(db, `vault-del-owner-${Date.now()}`);
    const editor = createTestUser(db, `vault-del-editor-${Date.now()}`);

    const vault = await orgService.createVault(null, owner, '删除测试库');
    await orgService.grantVaultPermission(vault.id, owner, editor, 'edit');

    const created = await vaultService.create(owner, MASTER_PASSWORD, {
      title: '待删除', password: 'pass1', vaultId: vault.id,
    });

    console.log('[TEST] delete: editor尝试删除(应拒绝) | itemId=%s | editorId=%s', created.id, editor);
    // editor 不能删除（需要 manage）
    await expect(vaultService.delete(created.id, editor)).rejects.toThrow('VAULT_PERMISSION_DENIED');
    console.log('[TEST] delete: editor权限拒绝正确 | 错误码=VAULT_PERMISSION_DENIED');

    console.log('[TEST] delete: owner执行删除 | itemId=%s | ownerId=%s', created.id, owner);
    // owner (manage) 可以删除
    await vaultService.delete(created.id, owner);
    console.log('[TEST] delete: owner删除成功');
  });

  it('移动密码项到密码库需要目标密码库的 edit 权限', async () => {
    const owner = createTestUser(db, `vault-move-owner-${Date.now()}`);
    const editor = createTestUser(db, `vault-move-editor-${Date.now()}`);
    const viewer = createTestUser(db, `vault-move-viewer-${Date.now()}`);

    const vault = await orgService.createVault(null, owner, '移动目标库');
    await orgService.grantVaultPermission(vault.id, owner, editor, 'edit');
    await orgService.grantVaultPermission(vault.id, owner, viewer, 'view');

    // owner 创建个人密码项并移动到密码库
    const personal = await vaultService.create(owner, MASTER_PASSWORD, {
      title: '待移动项', password: 'pass1',
    });
    await vaultService.update(personal.id, owner, MASTER_PASSWORD, { vaultId: vault.id });
    expect(personal.id).toBeDefined();

    // editor 创建个人密码项后尝试移动到密码库（editor 有 edit 权限，应成功）
    const editorItem = await vaultService.create(editor, MASTER_PASSWORD, {
      title: 'Editor待移动', password: 'pass2',
    });
    await vaultService.update(editorItem.id, editor, MASTER_PASSWORD, { vaultId: vault.id });

    // viewer 创建个人密码项后尝试移动到密码库（viewer 只有 view 权限，应失败）
    const viewerItem = await vaultService.create(viewer, MASTER_PASSWORD, {
      title: 'Viewer待移动', password: 'pass3',
    });
    await expect(vaultService.update(viewerItem.id, viewer, MASTER_PASSWORD, { vaultId: vault.id })).rejects.toThrow('VAULT_PERMISSION_DENIED');
  });
});

describe('VaultService - 组织角色继承', () => {
  const vaultService = new VaultService();
  const orgService = new OrgService();
  let db: ReturnType<typeof getDb>;

  beforeAll(() => {
    db = getDb();
  });

  it('组织 owner 自动获得密码库 manage 权限', async () => {
    const owner = createTestUser(db, `org-owner-${Date.now()}`);
    const org = await orgService.createOrg(owner, '角色继承组织');
    const vault = await orgService.createVault(org.id, owner, '组织密码库');

    // owner 可以在密码库中创建密码项（需要 edit 权限，但 owner 通过角色继承获得 manage）
    const created = await vaultService.create(owner, MASTER_PASSWORD, {
      title: 'Owner创建', password: 'pass1', vaultId: vault.id,
    });
    expect(created.id).toBeDefined();

    // owner 可以删除（需要 manage 权限）
    await vaultService.delete(created.id, owner);
  });

  it('组织 admin 自动获得密码库 manage 权限', async () => {
    const owner = createTestUser(db, `org-admin-owner-${Date.now()}`);
    const admin = createTestUser(db, `org-admin-${Date.now()}`);
    const org = await orgService.createOrg(owner, 'Admin继承组织');

    await orgService.addMember(org.id, owner, admin, 'admin');
    const vault = await orgService.createVault(org.id, owner, 'Admin密码库');

    // admin 可以创建
    const created = await vaultService.create(admin, MASTER_PASSWORD, {
      title: 'Admin创建', password: 'pass1', vaultId: vault.id,
    });
    expect(created.id).toBeDefined();

    // admin 可以删除
    await vaultService.delete(created.id, admin);
  });

  it('组织普通成员不自动获得密码库权限', async () => {
    const owner = createTestUser(db, `org-member-owner-${Date.now()}`);
    const member = createTestUser(db, `org-member-${Date.now()}`);
    const org = await orgService.createOrg(owner, '成员权限组织');

    await orgService.addMember(org.id, owner, member, 'member');
    const vault = await orgService.createVault(org.id, owner, '成员受限库');

    console.log('[TEST] 角色继承: 普通成员尝试创建密码库项(应拒绝) | vaultId=%s | memberId=%s', vault.id, member);
    // member 不能在密码库中创建
    await expect(vaultService.create(member, MASTER_PASSWORD, {
      title: 'Member创建', password: 'pass1', vaultId: vault.id,
    })).rejects.toThrow('VAULT_PERMISSION_DENIED');
    console.log('[TEST] 角色继承: 普通成员权限拒绝正确 | 错误码=VAULT_PERMISSION_DENIED');
  });
});

describe('VaultService - list 权限过滤', () => {
  const vaultService = new VaultService();
  const orgService = new OrgService();
  let db: ReturnType<typeof getDb>;

  beforeAll(() => {
    db = getDb();
  });

  it('按 vaultId 查询需要 view 权限', async () => {
    const owner = createTestUser(db, `list-vault-owner-${Date.now()}`);
    const outsider = createTestUser(db, `list-vault-outsider-${Date.now()}`);

    const vault = await orgService.createVault(null, owner, '查询权限库');
    await vaultService.create(owner, MASTER_PASSWORD, {
      title: '库内项', password: 'pass1', vaultId: vault.id,
    });

    // owner 可以查询
    const ownerResult = await vaultService.list(owner, { vaultId: vault.id });
    expect(ownerResult.items.length).toBeGreaterThanOrEqual(1);

    // outsider 不能查询
    await expect(vaultService.list(outsider, { vaultId: vault.id })).rejects.toThrow('VAULT_PERMISSION_DENIED');
  });

  it('未指定 vaultId 时只返回个人项', async () => {
    const owner = createTestUser(db, `list-all-owner-${Date.now()}`);
    const viewer = createTestUser(db, `list-all-viewer-${Date.now()}`);

    // 创建个人项
    await vaultService.create(owner, MASTER_PASSWORD, { title: '个人项', password: 'pass1' });

    // 创建密码库和密码库项
    const vault = await orgService.createVault(null, owner, '混合查询库');
    await orgService.grantVaultPermission(vault.id, owner, viewer, 'view');
    await vaultService.create(owner, MASTER_PASSWORD, {
      title: '库内项', password: 'pass2', vaultId: vault.id,
    });

    // owner 未指定 vaultId 时只看到个人项
    const ownerResult = await vaultService.list(owner, {});
    expect(ownerResult.items.length).toBeGreaterThanOrEqual(1);
    expect(ownerResult.items.every((i) => i.vaultId === null || i.vaultId === undefined)).toBe(true);

    // owner 指定 vaultId 时看到库内项
    const ownerVaultResult = await vaultService.list(owner, { vaultId: vault.id });
    expect(ownerVaultResult.items.length).toBeGreaterThanOrEqual(1);
    expect(ownerVaultResult.items.every((i) => i.vaultId === vault.id)).toBe(true);

    // viewer 未指定 vaultId 时看不到个人项（没有个人项）
    const viewerResult = await vaultService.list(viewer, {});
    expect(viewerResult.items.length).toBe(0);

    // viewer 指定 vaultId 时看到库内项
    const viewerVaultResult = await vaultService.list(viewer, { vaultId: vault.id });
    expect(viewerVaultResult.items.every((i) => i.vaultId === vault.id)).toBe(true);
  });
});

describe('VaultService - vaultId 字段', () => {
  const vaultService = new VaultService();
  const orgService = new OrgService();
  let db: ReturnType<typeof getDb>;

  beforeAll(() => {
    db = getDb();
  });

  it('个人密码项的 vaultId 为 null', async () => {
    const userId = createTestUser(db, `vaultid-personal-${Date.now()}`);
    const created = await vaultService.create(userId, MASTER_PASSWORD, {
      title: '个人项', password: 'pass1',
    });

    const decrypted = await vaultService.getDecrypted(created.id, userId, MASTER_PASSWORD);
    expect(decrypted.vaultId).toBeNull();
  });

  it('密码库内密码项的 vaultId 正确设置', async () => {
    const userId = createTestUser(db, `vaultid-vault-${Date.now()}`);
    const vault = await orgService.createVault(null, userId, 'VaultId测试库');

    const created = await vaultService.create(userId, MASTER_PASSWORD, {
      title: '库内项', password: 'pass1', vaultId: vault.id,
    });

    const decrypted = await vaultService.getDecrypted(created.id, userId, MASTER_PASSWORD);
    expect(decrypted.vaultId).toBe(vault.id);
  });
});
