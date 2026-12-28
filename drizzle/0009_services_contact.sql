CREATE TABLE `contact_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`message` text NOT NULL,
	`locale` text NOT NULL,
	`created_at` text NOT NULL,
	`read_at` text
);
--> statement-breakpoint
CREATE TABLE `service_translations` (
	`service_id` integer NOT NULL,
	`locale` text NOT NULL,
	`title` text,
	`description` text,
	PRIMARY KEY(`service_id`, `locale`),
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `services` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer NOT NULL,
	`published` integer DEFAULT 1,
	`created_at` text,
	`updated_at` text
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__backup_profile_translations` AS SELECT * FROM `profile_translations`;
--> statement-breakpoint
CREATE TABLE `__new_profile` (
	`id` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	`site_name` text NOT NULL,
	`handle` text NOT NULL,
	`name` text NOT NULL,
	`dob` text,
	`avatar_path` text,
	`favicon_path` text,
	`source_repo_url` text,
	`enabled_sections` text DEFAULT '["home","services","projects","about","experience","skills","contact"]',
	`design_direction` text DEFAULT 'original',
	`search_console_verification` text,
	`updated_at` text
);
--> statement-breakpoint
INSERT INTO `__new_profile`("id", "site_name", "handle", "name", "dob", "avatar_path", "favicon_path", "source_repo_url", "enabled_sections", "design_direction", "search_console_verification", "updated_at") SELECT "id", "site_name", "handle", "name", "dob", "avatar_path", "favicon_path", "source_repo_url", "enabled_sections", "design_direction", "search_console_verification", "updated_at" FROM `profile`;--> statement-breakpoint
DROP TABLE `profile`;--> statement-breakpoint
ALTER TABLE `__new_profile` RENAME TO `profile`;
--> statement-breakpoint
INSERT INTO `profile_translations` SELECT * FROM `__backup_profile_translations`;
--> statement-breakpoint
DROP TABLE `__backup_profile_translations`;--> statement-breakpoint
PRAGMA foreign_keys=ON;