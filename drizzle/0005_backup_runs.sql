CREATE TABLE `backup_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`trigger` text NOT NULL,
	`filename` text NOT NULL,
	`size_bytes` integer,
	`sha256` text,
	`local_status` text NOT NULL,
	`webdav_status` text,
	`s3_status` text,
	`error` text
);
