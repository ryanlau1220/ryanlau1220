CREATE TABLE `knowledge_documents` (
	`entry_id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`markdown` text NOT NULL,
	`search_text` text NOT NULL,
	`synchronized_at` integer NOT NULL
);
