CREATE TABLE `knowledge_vectors` (
	`entry_id` text NOT NULL,
	`revision` integer NOT NULL,
	`next_attempt_at` integer DEFAULT 0 NOT NULL,
	`indexed_at` integer,
	`embedding_hash` text,
	PRIMARY KEY(`entry_id`, `revision`)
);
--> statement-breakpoint
CREATE INDEX `knowledge_vectors_due_idx` ON `knowledge_vectors` (`next_attempt_at`,`entry_id`);