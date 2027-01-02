CREATE TABLE `stress_contributors` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`removed_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stress_contributors_name` ON `stress_contributors` (lower("name"));--> statement-breakpoint
CREATE TABLE `stress_rating_contributors` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`rating_id` integer NOT NULL,
	`contributor_id` integer NOT NULL,
	`side` text NOT NULL,
	FOREIGN KEY (`rating_id`) REFERENCES `stress_ratings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`contributor_id`) REFERENCES `stress_contributors`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "stress_rating_contributors_side" CHECK("stress_rating_contributors"."side" in ('adding', 'relieving'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stress_rating_contributors_once` ON `stress_rating_contributors` (`rating_id`,`contributor_id`);--> statement-breakpoint
INSERT INTO `stress_contributors` (`name`) VALUES ('Work'), ('Training'), ('Sleep'), ('Food'), ('Family'), ('Friends'), ('Money'), ('Health');