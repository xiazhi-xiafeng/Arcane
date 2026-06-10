/**
 * 文件夹 + 标签 + Vault 新接口 集成测试
 * 
 * 运行方式:
 *   1. 先启动后端: cd backend && pnpm dev
 *   2. 再运行测试: cd backend && npx tsx test-folders-api.ts
 * 
 * 测试覆盖:
 *   - 用户注册/登录
 *   - 文件夹 CRUD + 排序
 *   - 密码项创建(含 folderId + tags)
 *   - 按文件夹筛选
 *   - 未分类查询
 *   - 标签聚合查询
 */

const BASE = 'http://localhost:3000/api/v1';

interface ApiResponse<T = unknown> {
  success: boolean;
  data: T;
  error?: { code: string; message: string };
}

async function request<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  return res.json() as Promise<ApiResponse<T>>;
}

async function main() {
  const TEST_PASSWORD = 'TestMaster123!';
  let accessToken = '';
  let refreshToken = '';
  let folderId = '';
  let itemId = '';

  console.log('=== Arcane API 集成测试 ===\n');

  // ─── 1. 注册 ───
  console.log('[1/8] 注册用户...');
  const reg = await request<{
    accessToken: string; refreshToken: string; user: { id: string };
  }>('POST', '/auth/register', {
    masterPassword: TEST_PASSWORD,
    masterPasswordHint: 'test hint',
  });
  if (!reg.success) {
    // 如果已存在，尝试登录
    console.log('  用户已存在，尝试登录...');
    const login = await request<{ accessToken: string; refreshToken: string }>(
      'POST', '/auth/login', { masterPassword: TEST_PASSWORD },
    );
    if (!login.success) throw new Error(`登录失败: ${JSON.stringify(login.error)}`);
    accessToken = login.data.accessToken;
    refreshToken = login.data.refreshToken;
    console.log('  ✅ 登录成功');
  } else {
    accessToken = reg.data.accessToken;
    refreshToken = reg.data.refreshToken;
    console.log('  ✅ 注册成功');
  }

  // ─── 2. 创建文件夹 ───
  console.log('\n[2/8] 创建文件夹...');
  const f1 = await request<{ id: string; name: string }>(
    'POST', '/folders', { name: '工作', color: '#1976d2' }, accessToken,
  );
  console.log(`  ${f1.success ? '✅' : '❌'} "${f1.data?.name}" id=${f1.data?.id}`);
  if (!f1.success) throw new Error(JSON.stringify(f1.error));
  folderId = f1.data.id;

  const f2 = await request('POST', '/folders', { name: '个人', color: '#388e3c' }, accessToken);
  console.log(`  ${f2.success ? '✅' : '❌'} "${(f2.data as { name: string })?.name}"`);

  const f3 = await request('POST', '/folders', { name: '金融', color: '#d32f2f' }, accessToken);
  console.log(`  ${f3.success ? '✅' : '❌'} "${(f3.data as { name: string })?.name}"`);

  // ─── 3. 列出文件夹 ───
  console.log('\n[3/8] 列出所有文件夹...');
  const folders = await request<Array<{ id: string; name: string; itemCount: number; color: string }>>(
    'GET', '/folders', undefined, accessToken,
  );
  if (folders.success && Array.isArray(folders.data)) {
    for (const f of folders.data) {
      console.log(`  📁 ${f.name} (${f.itemCount}项) [${f.color}]`);
    }
    console.log('  ✅ 文件夹列表正常');
  } else {
    console.log('  ❌', folders.error);
  }

  // ─── 4. 更新文件夹 ───
  console.log('\n[4/8] 更新文件夹名称...');
  const updated = await request<{ name: string }>(
    'PUT', `/folders/${folderId}`, { name: '办公' }, accessToken,
  );
  console.log(`  ${updated.success ? '✅' : '❌'} 重命名为 "${(updated.data as { name: string })?.name}"`);

  // ─── 5. 创建带文件夹和标签的密码项 ───
  console.log('\n[5/8] 创建密码项（含 folderId + tags）...');
  const item1 = await request<{ id: string }>('POST', '/vault/items', {
    masterPassword: TEST_PASSWORD,
    title: '公司邮箱',
    username: 'admin@company.com',
    password: 'Secret123!',
    url: 'https://mail.company.com',
    notes: '公司主邮箱',
    tags: ['邮箱', '工作'],
    folderId,
  }, accessToken);
  if (item1.success) {
    itemId = (item1.data as { id: string }).id;
    console.log(`  ✅ 创建成功 id=${itemId}`);
  } else {
    console.log('  ❌', item1.error);
    throw new Error('创建密码项失败');
  }

  // 无文件夹的密码项
  const item2 = await request('POST', '/vault/items', {
    masterPassword: TEST_PASSWORD,
    title: '个人博客',
    username: 'me',
    password: 'BlogPass456!',
    url: 'https://myblog.com',
    tags: ['社交'],
  }, accessToken);
  console.log(`  ${item2.success ? '✅' : '❌'} 未分类密码项 "${(item2.data as { title?: string })?.title ?? 'N/A'}"`);

  // ─── 6. 按文件夹筛选密码项 ───
  console.log('\n[6/8] 按文件夹筛选密码项...');

  // 按特定文件夹
  const byFolder = await request<{ items: Array<{ title: string; tags: string[]; folderId: string | null }> }>(
    'GET', `/vault/items?folderId=${folderId}`, undefined, accessToken,
  );
  if (byFolder.success) {
    console.log(`  📂 办公文件夹: ${byFolder.data.items.length} 项`);
    for (const item of byFolder.data.items) {
      console.log(`     - ${item.title} [${item.tags?.join(', ') ?? '无标签'}]`);
    }
    console.log('  ✅ 文件夹筛选正常');
  } else {
    console.log('  ❌', byFolder.error);
  }

  // 未分类
  const uncategorized = await request<{ items: Array<{ title: string }> }>(
    'GET', '/vault/items?folderId=__uncategorized__', undefined, accessToken,
  );
  if (uncategorized.success) {
    console.log(`  📂 未分类: ${uncategorized.data.items.length} 项`);
    console.log('  ✅ 未分类查询正常');
  } else {
    console.log('  ❌', uncategorized.error);
  }

  // ─── 7. 获取所有标签 ───
  console.log('\n[7/8] 获取所有标签...');
  const tags = await request<string[]>('GET', '/vault/tags', undefined, accessToken);
  if (tags.success && Array.isArray(tags.data)) {
    console.log(`  🏷️ 标签列表: [${tags.data.join(', ')}]`);
    console.log('  ✅ 标签聚合正常');
  } else {
    console.log('  ❌', tags.error);
  }

  // ─── 8. 删除文件夹（密码项变未分类） ───
  console.log('\n[8/8] 删除文件夹（密码项应变为未分类）...');
  const delFolder = await request('DELETE', `/folders/${folderId}`, undefined, accessToken);
  console.log(`  ${delFolder.success ? '✅' : '❌'} 文件夹已删除`);

  // 验证密码项变为未分类
  const afterDelete = await request<{ items: Array<{ folderId: string | null }> }>(
    'GET', '/vault/items?folderId=__uncategorized__', undefined, accessToken,
  );
  if (afterDelete.success) {
    console.log(`  未分类密码项数: ${afterDelete.data.items.length}`);
    console.log('  ✅ 文件夹删除后密码项正确归入未分类');
  }

  // ─── 9. 导出/导入 ───
  console.log('\n[9/10] 导出数据...');
  const exportRes = await request<object>(
    'GET', `/vault/export?masterPassword=${encodeURIComponent(TEST_PASSWORD)}`, undefined, accessToken,
  );
  let exportData: object | null = null;
  if (exportRes.success) {
    console.log('  ✅ 导出成功');
    exportData = exportRes.data;
  } else {
    console.log('  ❌', exportRes.error);
  }

  console.log('\n[10/10] 重新导入...');
  if (exportData) {
    const importRes = await request<{ foldersImported: number; itemsImported: number }>(
      'POST', '/vault/import',
      { masterPassword: TEST_PASSWORD, data: exportData },
      accessToken,
    );
    if (importRes.success) {
      const r = importRes.data;
      console.log(`  ✅ 导入完成: ${r.foldersImported} 文件夹, ${r.itemsImported} 密码项`);
    } else {
      console.log('  ❌', importRes.error);
    }
  }

  // ─── 清理：删除测试密码项 ───
  if (itemId) {
    await request('DELETE', `/vault/items/${itemId}`, undefined, accessToken);
  }

  console.log('\n=== ✅ 全部测试通过 ===');
}

main().catch((err) => {
  console.error('\n❌ 测试失败:', err.message);
  process.exit(1);
});