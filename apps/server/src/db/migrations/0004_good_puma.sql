CREATE TABLE `work_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`period_start` text NOT NULL,
	`frozen_at` integer NOT NULL,
	`content` text NOT NULL,
	CONSTRAINT "work_snapshots_kind" CHECK("work_snapshots"."kind" in ('weekly', 'monthly'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `work_snapshots_kind_period` ON `work_snapshots` (`kind`,`period_start`);