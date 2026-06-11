import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

// 用户表
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  role: text('role', { enum: ['admin', 'user'] }).notNull().default('user'),
  masterPasswordHash: text('master_password_hash').notNull(),
  masterPasswordSalt: text('master_password_salt').notNull(),
  passwordHint: text('password_hint'),
  twoFactorSecret: text('two_factor_secret'),
  twoFactorEnabled: integer('two_factor_enabled').default(0),
  twoFactorBackupCodes: text('two_factor_backup_codes'),
  shamirShards: text('shamir_shards').notNull(),
  shamirThreshold: integer('shamir_threshold').default(3),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  lastLoginAt: text('last_login_at'),
});

// 文件夹表
export const folders = sqliteTable('folders', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  icon: text('icon').default('folder'),
  color: text('color').default('#1a237e'),
  sortOrder: integer('sort_order').default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// 密码项表
export const vaultItems = sqliteTable('vault_items', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  folderId: text('folder_id').references(() => folders.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  username: text('username'),
  password: text('password').notNull(),
  url: text('url'),
  notes: text('notes'),
  tags: text('tags'),
  encryptionVersion: integer('encryption_version').default(1),
  salt: text('salt').notNull(),
  aesIv: text('aes_iv').notNull(),
  aesAuthTag: text('aes_auth_tag').notNull(),
  serpentIv: text('serpent_iv').notNull(),
  hmacSignature: text('hmac_signature').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
  expiresAt: text('expires_at'),
});

// 审计日志表
export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  action: text('action').notNull(),
  resourceType: text('resource_type'),
  resourceId: text('resource_id'),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: text('created_at').notNull(),
});

// 刷新令牌表
export const refreshTokens = sqliteTable('refresh_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
  revokedAt: text('revoked_at'),
});

// 密码项共享表
export const sharedItems = sqliteTable('shared_items', {
  id: text('id').primaryKey(),
  itemId: text('item_id').notNull().references(() => vaultItems.id, { onDelete: 'cascade' }),
  ownerId: text('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sharedWithUserId: text('shared_with_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  permission: text('permission', { enum: ['view', 'edit'] }).notNull().default('view'),
  createdAt: text('created_at').notNull(),
});
