CREATE TABLE `chat_undo_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`conversation_id` integer NOT NULL,
	`turn` integer NOT NULL,
	`rows` text NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "chat_undo_records_turn" CHECK("chat_undo_records"."turn" >= 1 and typeof("chat_undo_records"."turn") = 'integer')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_undo_records_answer` ON `chat_undo_records` (`conversation_id`,`turn`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_chat_changes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`conversation_id` integer NOT NULL,
	`turn` integer NOT NULL,
	`place` integer NOT NULL,
	`tool` text NOT NULL,
	`input` text NOT NULL,
	`summary` text NOT NULL,
	`state` text NOT NULL,
	`decided_at` integer,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "chat_changes_turn" CHECK("__new_chat_changes"."turn" >= 1 and typeof("__new_chat_changes"."turn") = 'integer'),
	CONSTRAINT "chat_changes_place_whole" CHECK("__new_chat_changes"."place" >= 0 and typeof("__new_chat_changes"."place") = 'integer'),
	CONSTRAINT "chat_changes_state" CHECK("__new_chat_changes"."state" in ('waiting', 'confirmed', 'cancelled', 'undone')),
	CONSTRAINT "chat_changes_decided" CHECK(("__new_chat_changes"."state" = 'waiting') = ("__new_chat_changes"."decided_at" is null))
);
--> statement-breakpoint
INSERT INTO `__new_chat_changes`("id", "conversation_id", "turn", "place", "tool", "input", "summary", "state", "decided_at") SELECT "id", "conversation_id", "turn", "place", "tool", "input", "summary", "state", "decided_at" FROM `chat_changes`;--> statement-breakpoint
DROP TABLE `chat_changes`;--> statement-breakpoint
ALTER TABLE `__new_chat_changes` RENAME TO `chat_changes`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `chat_changes_place` ON `chat_changes` (`conversation_id`,`turn`,`place`);