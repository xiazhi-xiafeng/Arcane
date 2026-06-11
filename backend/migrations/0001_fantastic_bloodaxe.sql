-- 为已有用户添加 username 和 role 字段
-- 先添加可为空的 username
ALTER TABLE `users` ADD `username` text;--> statement-breakpoint
ALTER TABLE `users` ADD `role` text DEFAULT 'user' NOT NULL;--> statement-breakpoint
-- 为已有用户设置默认用户名（使用 id 作为用户名）
UPDATE `users` SET `username` = 'user_' || substr(`id`, 1, 8) WHERE `username` IS NULL;--> statement-breakpoint
-- 将 username 设为 NOT NULL 并创建唯一索引
-- SQLite 不支持 ALTER COLUMN，需要重建表
CREATE TABLE `_users_tmp` (
  `id` text PRIMARY KEY NOT NULL,
  `username` text NOT NULL,
  `role` text DEFAULT 'user' NOT NULL,
  `master_password_hash` text NOT NULL,
  `master_password_salt` text NOT NULL,
  `password_hint` text,
  `two_factor_secret` text,
  `two_factor_enabled` integer DEFAULT 0,
  `two_factor_backup_codes` text,
  `shamir_shards` text NOT NULL,
  `shamir_threshold` integer DEFAULT 3,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL,
  `last_login_at` text
);--> statement-breakpoint
INSERT INTO `_users_tmp` SELECT `id`, `username`, `role`, `master_password_hash`, `master_password_salt`, `password_hint`, `two_factor_secret`, `two_factor_enabled`, `two_factor_backup_codes`, `shamir_shards`, `shamir_threshold`, `created_at`, `updated_at`, `last_login_at` FROM `users`;--> statement-breakpoint
DROP TABLE `users`;--> statement-breakpoint
ALTER TABLE `_users_tmp` RENAME TO `users`;--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
-- 第一个用户自动设为管理员
UPDATE `users` SET `role` = 'admin' WHERE `id` = (SELECT `id` FROM `users` ORDER BY `created_at` ASC LIMIT 1);--> statement-breakpoint
ALTER TABLE `vault_items` ADD `expires_at` text;
