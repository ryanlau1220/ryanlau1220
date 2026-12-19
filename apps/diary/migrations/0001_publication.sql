CREATE TABLE `publication_outbox` (
	`entry_id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `publications` (
	`entry_id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`draft_version` integer NOT NULL,
	`diary_slug` text,
	`portfolio` integer NOT NULL,
	`agent` integer NOT NULL,
	`snapshot` text,
	`published_at` integer NOT NULL,
	FOREIGN KEY (`entry_id`) REFERENCES `entries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `publications_diary_slug_unique` ON `publications` (`diary_slug`);--> statement-breakpoint
CREATE INDEX `publications_agent_idx` ON `publications` (`agent`);--> statement-breakpoint
CREATE INDEX `publications_portfolio_idx` ON `publications` (`portfolio`);--> statement-breakpoint
ALTER TABLE `entries` ADD `draft_version` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
CREATE TRIGGER publication_created AFTER INSERT ON publications
BEGIN
  INSERT OR REPLACE INTO publication_outbox (entry_id, revision, updated_at)
  VALUES (NEW.entry_id, NEW.revision, NEW.published_at);
END;
--> statement-breakpoint
CREATE TRIGGER publication_changed AFTER UPDATE ON publications
BEGIN
  INSERT OR REPLACE INTO publication_outbox (entry_id, revision, updated_at)
  VALUES (NEW.entry_id, NEW.revision, NEW.published_at);
END;
--> statement-breakpoint
CREATE TRIGGER publication_deleted AFTER DELETE ON publications
BEGIN
  INSERT OR REPLACE INTO publication_outbox (entry_id, revision, updated_at)
  VALUES (OLD.entry_id, OLD.revision + 1, CAST(unixepoch('subsec') * 1000 AS INTEGER));
END;
