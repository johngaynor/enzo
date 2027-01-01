CREATE TABLE `deliverable_date_changes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`deliverable_id` integer NOT NULL,
	`old_date` text NOT NULL,
	`new_date` text NOT NULL,
	`changed_at` integer NOT NULL,
	FOREIGN KEY (`deliverable_id`) REFERENCES `deliverables`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `deliverables` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`goal_id` integer NOT NULL,
	`title` text NOT NULL,
	`start_date` text NOT NULL,
	`due_date` text NOT NULL,
	`finished_on` text,
	`notes` text,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "deliverables_due_on_or_after_start" CHECK("deliverables"."due_date" >= "deliverables"."start_date")
);
--> statement-breakpoint
CREATE TABLE `goal_date_changes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`goal_id` integer NOT NULL,
	`old_date` text NOT NULL,
	`new_date` text NOT NULL,
	`changed_at` integer NOT NULL,
	FOREIGN KEY (`goal_id`) REFERENCES `goals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `goals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`why` text,
	`target_date` text NOT NULL,
	`dropped_at` integer,
	`achieved_on` text
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`name` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`period_start` text NOT NULL,
	`frozen_at` integer NOT NULL,
	`content` text NOT NULL,
	CONSTRAINT "snapshots_kind" CHECK("snapshots"."kind" in ('daily', 'weekly', 'monthly', 'quarterly'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `snapshots_kind_period` ON `snapshots` (`kind`,`period_start`);--> statement-breakpoint
CREATE TABLE `task_moves` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`from_day` text,
	`to_day` text,
	`reason` text NOT NULL,
	`moved_at` integer NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "task_moves_has_a_day" CHECK("task_moves"."from_day" is not null or "task_moves"."to_day" is not null),
	CONSTRAINT "task_moves_reason" CHECK("task_moves"."reason" in ('carry_over', 'by_hand'))
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`day` text,
	`deliverable_id` integer,
	`done_on` text,
	`position` integer NOT NULL,
	FOREIGN KEY (`deliverable_id`) REFERENCES `deliverables`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "tasks_position_whole" CHECK("tasks"."position" >= 0 and typeof("tasks"."position") = 'integer')
);
