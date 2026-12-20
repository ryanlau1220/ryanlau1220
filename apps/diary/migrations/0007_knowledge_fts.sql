CREATE VIRTUAL TABLE knowledge_fts USING fts5(
  search_text,
  content = 'knowledge_documents',
  content_rowid = 'rowid',
  tokenize = "unicode61 remove_diacritics 2 tokenchars '+#._-'"
);
--> statement-breakpoint
CREATE TRIGGER knowledge_fts_insert AFTER INSERT ON knowledge_documents
BEGIN
  INSERT INTO knowledge_fts (rowid, search_text) VALUES (NEW.rowid, NEW.search_text);
END;
--> statement-breakpoint
CREATE TRIGGER knowledge_fts_update AFTER UPDATE OF search_text ON knowledge_documents
BEGIN
  INSERT INTO knowledge_fts (knowledge_fts, rowid, search_text)
  VALUES ('delete', OLD.rowid, OLD.search_text);
  INSERT INTO knowledge_fts (rowid, search_text) VALUES (NEW.rowid, NEW.search_text);
END;
--> statement-breakpoint
CREATE TRIGGER knowledge_fts_delete AFTER DELETE ON knowledge_documents
BEGIN
  INSERT INTO knowledge_fts (knowledge_fts, rowid, search_text)
  VALUES ('delete', OLD.rowid, OLD.search_text);
END;
--> statement-breakpoint
INSERT INTO knowledge_fts (knowledge_fts) VALUES ('rebuild');
