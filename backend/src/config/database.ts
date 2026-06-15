import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from '../models/schema.js';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 使用绝对路径，避免工作目录变化导致数据库文件不一致
const DB_PATH = process.env.DATABASE_URL || path.resolve(__dirname, '../../db/arcane.db');

function ensureDbDir(): void {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

let dbInstance: ReturnType<typeof drizzle> | null = null;
let sqliteInstance: Database.Database | null = null;

export function getSqlite(): Database.Database {
  if (!sqliteInstance) {
    // 确保数据库已初始化
    getDb();
  }
  return sqliteInstance!;
}

export function getDb() {
  if (!dbInstance) {
    ensureDbDir();
    const sqlite = new Database(DB_PATH);

    // 启用 WAL 模式提升并发性能
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');

    // 创建表
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        master_password_hash TEXT NOT NULL,
        master_password_salt TEXT NOT NULL,
        password_hint TEXT,
        two_factor_secret TEXT,
        two_factor_enabled INTEGER DEFAULT 0,
        two_factor_backup_codes TEXT,
        shamir_shards TEXT NOT NULL,
        shamir_threshold INTEGER DEFAULT 3,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_login_at TEXT
      );

      CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        icon TEXT DEFAULT 'folder',
        color TEXT DEFAULT '#1a237e',
        sort_order INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        icon TEXT,
        created_by TEXT NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS org_members (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'member',
        joined_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vaults (
        id TEXT PRIMARY KEY,
        org_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT,
        icon TEXT,
        created_by TEXT NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vault_items (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        vault_id TEXT REFERENCES vaults(id) ON DELETE SET NULL,
        folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        username TEXT,
        password TEXT NOT NULL,
        url TEXT,
        notes TEXT,
        tags TEXT,
        encryption_version INTEGER DEFAULT 1,
        salt TEXT NOT NULL,
        aes_iv TEXT NOT NULL,
        aes_auth_tag TEXT NOT NULL,
        serpent_iv TEXT NOT NULL,
        hmac_signature TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        expires_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_vault_user ON vault_items(user_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_vault_items_vault_id ON vault_items(vault_id);
      CREATE INDEX IF NOT EXISTS folders_user_id_idx ON folders(user_id);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id),
        action TEXT NOT NULL,
        resource_type TEXT,
        resource_id TEXT,
        ip_address TEXT,
        user_agent TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS refresh_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        revoked_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_audit_user_time ON audit_logs(user_id, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_org_members_org ON org_members(org_id);
      CREATE INDEX IF NOT EXISTS idx_org_members_user ON org_members(user_id);

      CREATE TABLE IF NOT EXISTS vault_permissions (
        id TEXT PRIMARY KEY,
        vault_id TEXT NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        permission TEXT NOT NULL,
        granted_by TEXT NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_vault_permissions_vault ON vault_permissions(vault_id);
      CREATE INDEX IF NOT EXISTS idx_vault_permissions_user ON vault_permissions(user_id);
    `);

    // 增量迁移：为已有数据库添加新列
    const userColumns = sqlite.prepare("PRAGMA table_info('users')").all() as Array<{ name: string }>;
    const userColumnNames = userColumns.map((c) => c.name);
    if (!userColumnNames.includes('username')) {
      sqlite.exec('ALTER TABLE users ADD COLUMN username TEXT');
      // 为已有用户设置默认用户名
      sqlite.exec("UPDATE users SET username = 'user_' || substr(id, 1, 8) WHERE username IS NULL");
      console.log('[DB] 迁移: 添加 users.username 列');
    }
    if (!userColumnNames.includes('role')) {
      sqlite.exec("ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'user'");
      // 为已有用户设置默认角色
      sqlite.exec("UPDATE users SET role = 'user' WHERE role IS NULL");
      // 第一个用户自动设为管理员
      sqlite.exec("UPDATE users SET role = 'admin' WHERE id = (SELECT id FROM users ORDER BY created_at ASC LIMIT 1)");
      console.log('[DB] 迁移: 添加 users.role 列');
    }
    // 创建 username 唯一索引（如果不存在）
    const usernameIndexes = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='users_username_unique'").all() as Array<{ name: string }>;
    if (usernameIndexes.length === 0 && userColumnNames.includes('username')) {
      sqlite.exec('CREATE UNIQUE INDEX users_username_unique ON users(username)');
      console.log('[DB] 迁移: 创建 users.username 唯一索引');
    }

    const columns = sqlite.prepare("PRAGMA table_info('vault_items')").all() as Array<{ name: string }>;
    const columnNames = columns.map((c) => c.name);
    if (!columnNames.includes('expires_at')) {
      sqlite.exec('ALTER TABLE vault_items ADD COLUMN expires_at TEXT');
      console.log('[DB] 迁移: 添加 vault_items.expires_at 列');
    }
    if (!columnNames.includes('vault_id')) {
      sqlite.exec('ALTER TABLE vault_items ADD COLUMN vault_id TEXT REFERENCES vaults(id) ON DELETE SET NULL');
      console.log('[DB] 迁移: 添加 vault_items.vault_id 列');
    }
    // 创建 vault_id 索引（如果不存在）
    const vaultIdIndexes = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_vault_items_vault_id'").all() as Array<{ name: string }>;
    if (vaultIdIndexes.length === 0) {
      sqlite.exec('CREATE INDEX IF NOT EXISTS idx_vault_items_vault_id ON vault_items(vault_id)');
      console.log('[DB] 迁移: 创建 vault_items.vault_id 索引');
    }

    // 迁移：删除已废弃的 shared_items 表
    const sharedItemsTable = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='shared_items'").all() as Array<{ name: string }>;
    if (sharedItemsTable.length > 0) {
      sqlite.exec('DROP TABLE IF EXISTS shared_items');
      console.log('[DB] 迁移: 删除废弃的 shared_items 表');
    }

    // 迁移：为 vaults 表添加 vault_key_encrypted 列
    const vaultsColumns = sqlite.prepare("PRAGMA table_info('vaults')").all() as Array<{ name: string }>;
    const vaultsColumnNames = vaultsColumns.map((c) => c.name);
    if (!vaultsColumnNames.includes('vault_key_encrypted')) {
      sqlite.exec('ALTER TABLE vaults ADD COLUMN vault_key_encrypted TEXT');
      console.log('[DB] 迁移: 添加 vaults.vault_key_encrypted 列');
    }

    // 迁移：为 vault_permissions 表添加 encrypted_vault_key 列
    const vaultPermColumns = sqlite.prepare("PRAGMA table_info('vault_permissions')").all() as Array<{ name: string }>;
    const vaultPermColumnNames = vaultPermColumns.map((c) => c.name);
    if (!vaultPermColumnNames.includes('encrypted_vault_key')) {
      sqlite.exec('ALTER TABLE vault_permissions ADD COLUMN encrypted_vault_key TEXT');
      console.log('[DB] 迁移: 添加 vault_permissions.encrypted_vault_key 列');
    }

    // 迁移：为 folders 表添加 vault_id 列
    const foldersColumns = sqlite.prepare("PRAGMA table_info('folders')").all() as Array<{ name: string }>;
    const foldersColumnNames = foldersColumns.map((c) => c.name);
    if (!foldersColumnNames.includes('vault_id')) {
      sqlite.exec('ALTER TABLE folders ADD COLUMN vault_id TEXT REFERENCES vaults(id) ON DELETE CASCADE');
      console.log('[DB] 迁移: 添加 folders.vault_id 列');
    }

    // 迁移：为 audit_logs 表添加 details 列
    const auditColumns = sqlite.prepare("PRAGMA table_info('audit_logs')").all() as Array<{ name: string }>;
    const auditColumnNames = auditColumns.map((c) => c.name);
    if (!auditColumnNames.includes('details')) {
      sqlite.exec('ALTER TABLE audit_logs ADD COLUMN details TEXT');
      console.log('[DB] 迁移: 添加 audit_logs.details 列');
    }

    dbInstance = drizzle(sqlite, { schema });
    sqliteInstance = sqlite;
  }
  return dbInstance;
}

export function closeDb(): void {
  if (sqliteInstance) {
    sqliteInstance.close();
    sqliteInstance = null;
  }
  dbInstance = null;
}
