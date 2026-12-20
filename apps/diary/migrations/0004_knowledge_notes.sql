ALTER TABLE `entries` ADD `kind` text DEFAULT 'memory' NOT NULL;--> statement-breakpoint
ALTER TABLE `entries` ADD `body` text DEFAULT '' NOT NULL;