CREATE TABLE `hours_targets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`hours_per_week` real,
	`applies_from` text NOT NULL,
	CONSTRAINT "hours_targets_hours" CHECK("hours_targets"."hours_per_week" > 0 and "hours_targets"."hours_per_week" <= 168)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hours_targets_applies_from` ON `hours_targets` (`applies_from`);--> statement-breakpoint
CREATE TABLE `stress_ratings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`level` integer NOT NULL,
	`rated_at` integer NOT NULL,
	`note` text,
	CONSTRAINT "stress_ratings_level" CHECK("stress_ratings"."level" between 1 and 5 and typeof("stress_ratings"."level") = 'integer')
);
--> statement-breakpoint
CREATE TABLE `work_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	CONSTRAINT "work_sessions_end_on_or_after_start" CHECK("work_sessions"."ended_at" >= "work_sessions"."started_at")
);
