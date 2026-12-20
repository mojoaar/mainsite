CREATE TABLE `admin_users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`totp_secret` text,
	`totp_enabled` integer DEFAULT 0,
	`last_totp_step` integer,
	`created_at` text,
	`updated_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `admin_users_username_unique` ON `admin_users` (`username`);--> statement-breakpoint
CREATE TABLE `api_tokens` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`token_hash` text NOT NULL,
	`prefix` text NOT NULL,
	`scope` text NOT NULL,
	`last_used_at` text,
	`revoked_at` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_tokens_token_hash_unique` ON `api_tokens` (`token_hash`);--> statement-breakpoint
CREATE TABLE `experience` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`company` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`sort_order` integer NOT NULL,
	`published` integer DEFAULT 1,
	`created_at` text,
	`updated_at` text
);
--> statement-breakpoint
CREATE TABLE `experience_translations` (
	`experience_id` integer NOT NULL,
	`locale` text NOT NULL,
	`role` text,
	PRIMARY KEY(`experience_id`, `locale`),
	FOREIGN KEY (`experience_id`) REFERENCES `experience`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `profile` (
	`id` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	`site_name` text NOT NULL,
	`handle` text NOT NULL,
	`name` text NOT NULL,
	`dob` text,
	`avatar_path` text,
	`favicon_path` text,
	`source_repo_url` text,
	`enabled_sections` text DEFAULT '["home","projects","about","experience","skills"]',
	`design_direction` text DEFAULT 'original',
	`search_console_verification` text,
	`updated_at` text
);
--> statement-breakpoint
CREATE TABLE `profile_translations` (
	`profile_id` integer NOT NULL,
	`locale` text NOT NULL,
	`tagline` text,
	`intro` text,
	`about` text,
	`bio` text,
	`meta_description` text,
	`location` text,
	`footer` text,
	PRIMARY KEY(`profile_id`, `locale`),
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `project_translations` (
	`project_id` integer NOT NULL,
	`locale` text NOT NULL,
	`description` text,
	PRIMARY KEY(`project_id`, `locale`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`url` text,
	`repo_url` text,
	`visibility` text DEFAULT 'public' NOT NULL,
	`sort_order` integer NOT NULL,
	`published` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `projects_slug_unique` ON `projects` (`slug`);--> statement-breakpoint
CREATE TABLE `recovery_codes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`code_hash` text NOT NULL,
	`used_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `resource_samples` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ts` integer NOT NULL,
	`cpu_percent` real,
	`memory_used_bytes` integer,
	`memory_limit_bytes` integer,
	`data_used_bytes` integer,
	`database_bytes` integer,
	`wal_bytes` integer,
	`shm_bytes` integer,
	`other_data_bytes` integer,
	`uptime_seconds` integer,
	`network_ingress_bps` real,
	`network_egress_bps` real
);
--> statement-breakpoint
CREATE INDEX `idx_resource_samples_ts` ON `resource_samples` (`ts`);--> statement-breakpoint
CREATE TABLE `revisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` integer NOT NULL,
	`snapshot` text NOT NULL,
	`actor_type` text NOT NULL,
	`actor_id` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_revisions_entity_type_entity_id_created_at` ON `revisions` (`entity_type`,`entity_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`token_hash` text NOT NULL,
	`user_id` integer NOT NULL,
	`pending` integer DEFAULT 0 NOT NULL,
	`created_at` text,
	`last_seen_at` text,
	`expires_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE TABLE `skill_translations` (
	`skill_id` integer NOT NULL,
	`locale` text NOT NULL,
	`label` text,
	PRIMARY KEY(`skill_id`, `locale`),
	FOREIGN KEY (`skill_id`) REFERENCES `skills`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `skills` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer NOT NULL,
	`published` integer DEFAULT 1,
	`created_at` text,
	`updated_at` text
);
--> statement-breakpoint
CREATE TABLE `socials` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`platform` text NOT NULL,
	`url` text NOT NULL,
	`sort_order` integer NOT NULL
);
