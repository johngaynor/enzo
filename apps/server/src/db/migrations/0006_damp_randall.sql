CREATE TABLE `chat_changes` (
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
	CONSTRAINT "chat_changes_turn" CHECK("chat_changes"."turn" >= 1 and typeof("chat_changes"."turn") = 'integer'),
	CONSTRAINT "chat_changes_place_whole" CHECK("chat_changes"."place" >= 0 and typeof("chat_changes"."place") = 'integer'),
	CONSTRAINT "chat_changes_state" CHECK("chat_changes"."state" in ('waiting', 'confirmed', 'cancelled')),
	CONSTRAINT "chat_changes_decided" CHECK(("chat_changes"."state" = 'waiting') = ("chat_changes"."decided_at" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_changes_place` ON `chat_changes` (`conversation_id`,`turn`,`place`);