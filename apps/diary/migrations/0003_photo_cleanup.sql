CREATE TABLE `photo_cleanup` (
	`object_key` text PRIMARY KEY NOT NULL,
	`entry_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `photo_cleanup_entry_idx` ON `photo_cleanup` (`entry_id`);
--> statement-breakpoint
CREATE TRIGGER photo_removed AFTER DELETE ON photos
BEGIN
  INSERT OR IGNORE INTO photo_cleanup (object_key, entry_id)
  VALUES (OLD.object_key, OLD.entry_id);
END;
