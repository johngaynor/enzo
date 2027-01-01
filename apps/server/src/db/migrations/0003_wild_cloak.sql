CREATE TABLE `conversation_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`conversation_id` integer NOT NULL,
	`turn` integer NOT NULL,
	`from` text NOT NULL,
	`text` text NOT NULL,
	`source` text,
	`state` text,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "conversation_messages_turn" CHECK("conversation_messages"."turn" >= 1 and typeof("conversation_messages"."turn") = 'integer'),
	CONSTRAINT "conversation_messages_from" CHECK("conversation_messages"."from" in ('john', 'enzo')),
	CONSTRAINT "conversation_messages_state" CHECK("conversation_messages"."state" is null or "conversation_messages"."state" in ('finished', 'stopped', 'failed')),
	CONSTRAINT "conversation_messages_state_of_answers" CHECK(("conversation_messages"."from" = 'john') = ("conversation_messages"."state" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conversation_messages_place` ON `conversation_messages` (`conversation_id`,`turn`,`from`);--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`started_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `token_uses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`called_at` integer NOT NULL,
	`model` text NOT NULL,
	`tokens_in` integer,
	`tokens_out` integer,
	CONSTRAINT "token_uses_counts" CHECK(("token_uses"."tokens_in" is null and "token_uses"."tokens_out" is null) or (typeof("token_uses"."tokens_in") = 'integer' and typeof("token_uses"."tokens_out") = 'integer' and "token_uses"."tokens_in" >= 0 and "token_uses"."tokens_out" >= 0))
);
