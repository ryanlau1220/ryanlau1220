CREATE TABLE `photo_notes` (
	`photo_id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`transcript` text NOT NULL,
	`summary` text NOT NULL,
	`terms` text NOT NULL,
	`model` text NOT NULL,
	`reviewed_at` integer NOT NULL,
	FOREIGN KEY (`photo_id`) REFERENCES `photos`(`id`) ON UPDATE no action ON DELETE cascade
);
