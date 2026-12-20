import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { DiaryEntry, KnowledgeKind } from "../lib/diary";

// ---------------------------------------------------------------------------
// Better Auth tables (core schema for SQLite). Only the owner ever signs in.
// ---------------------------------------------------------------------------

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
};

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  ...timestamps,
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (table) => [index("account_user_id_idx").on(table.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    ...timestamps,
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

// ---------------------------------------------------------------------------
// Diary content
// ---------------------------------------------------------------------------

export interface EntryLink {
  label: string;
  url: string;
}

export const entries = sqliteTable(
  "entries",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    kind: text("kind").$type<KnowledgeKind>().notNull().default("memory"),
    body: text("body").notNull().default(""),
    eventName: text("event_name"),
    /** Calendar date of the memory, YYYY-MM-DD. Its year is the chapter. */
    entryDate: text("entry_date").notNull(),
    takeaways: text("takeaways", { mode: "json" }).$type<string[]>().notNull().default([]),
    feeling: text("feeling").notNull().default(""),
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default([]),
    links: text("links", { mode: "json" }).$type<EntryLink[]>().notNull().default([]),
    draftVersion: integer("draft_version").notNull().default(1),
    ...timestamps,
  },
  (table) => [index("entries_entry_date_idx").on(table.entryDate)],
);

export const photos = sqliteTable(
  "photos",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    /** Object key in the PHOTOS R2 bucket. */
    objectKey: text("object_key").notNull().unique(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    alt: text("alt").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamps.createdAt,
  },
  (table) => [index("photos_entry_id_idx").on(table.entryId, table.sortOrder)],
);

export const publications = sqliteTable(
  "publications",
  {
    entryId: text("entry_id")
      .primaryKey()
      .references(() => entries.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    draftVersion: integer("draft_version").notNull(),
    diarySlug: text("diary_slug").unique(),
    portfolio: integer("portfolio", { mode: "boolean" }).notNull(),
    agent: integer("agent", { mode: "boolean" }).notNull(),
    snapshot: text("snapshot", { mode: "json" }).$type<DiaryEntry>(),
    publishedAt: integer("published_at").notNull(),
  },
  (table) => [
    index("publications_agent_idx").on(table.agent),
    index("publications_portfolio_idx").on(table.portfolio),
  ],
);

export const publicationOutbox = sqliteTable("publication_outbox", {
  entryId: text("entry_id").primaryKey(),
  revision: integer("revision").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const knowledgeDocuments = sqliteTable("knowledge_documents", {
  entryId: text("entry_id").primaryKey(),
  revision: integer("revision").notNull(),
  markdown: text("markdown").notNull(),
  searchText: text("search_text").notNull(),
  synchronizedAt: integer("synchronized_at").notNull(),
});

export const photoCleanup = sqliteTable(
  "photo_cleanup",
  {
    objectKey: text("object_key").primaryKey(),
    entryId: text("entry_id").notNull(),
  },
  (table) => [index("photo_cleanup_entry_idx").on(table.entryId)],
);

export const photoNotes = sqliteTable("photo_notes", {
  photoId: text("photo_id")
    .primaryKey()
    .references(() => photos.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  transcript: text("transcript").notNull(),
  summary: text("summary").notNull(),
  terms: text("terms", { mode: "json" }).$type<string[]>().notNull(),
  model: text("model").notNull(),
  reviewedAt: integer("reviewed_at").notNull(),
});

export const knowledgeVectors = sqliteTable(
  "knowledge_vectors",
  {
    entryId: text("entry_id").notNull(),
    revision: integer("revision").notNull(),
    nextAttemptAt: integer("next_attempt_at").notNull().default(0),
    indexedAt: integer("indexed_at"),
    embeddingHash: text("embedding_hash"),
  },
  (table) => [
    primaryKey({ columns: [table.entryId, table.revision] }),
    index("knowledge_vectors_due_idx").on(table.nextAttemptAt, table.entryId),
  ],
);

export const schema = {
  user,
  session,
  account,
  verification,
  entries,
  photos,
  publications,
  publicationOutbox,
  knowledgeDocuments,
  photoCleanup,
  photoNotes,
  knowledgeVectors,
};
