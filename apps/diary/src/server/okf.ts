import type { DiaryEntry } from "../lib/diary";

// JSON strings are also double-quoted YAML 1.2 scalars.
export const OKF_VERSION = "0.3";

export function formatKnowledgeBody(entry: DiaryEntry) {
  return [
    `Date: ${entry.entryDate}`,
    entry.eventName ? `Event: ${entry.eventName}` : "",
    entry.body,
    entry.feeling,
    entry.takeaways.map((item) => `- ${item.replace(/\r?\n/g, "\n  ")}`).join("\n"),
    entry.tags.length ? `Tags: ${entry.tags.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function serializeConcept(entry: DiaryEntry, revision: number, publishedAt: number) {
  const frontmatter = {
    type: entry.kind && entry.kind !== "memory" ? entry.kind : "DiaryEntry",
    title: entry.title,
    tags: entry.tags,
    generated: { by: "process:diary-publication", at: new Date(publishedAt).toISOString() },
    ...(entry.links.length
      ? { sources: entry.links.map(({ label, url }) => ({ resource: url, title: label })) }
      : {}),
    entry_id: entry.id,
    revision,
  };
  const metadata = Object.entries(frontmatter)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join("\n");
  return `---\n${metadata}\n---\n\n${formatKnowledgeBody(entry)}\n`;
}
