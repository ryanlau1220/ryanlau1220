import { describe, expect, it } from "vitest";
import { parseDocument } from "yaml";
import type { DiaryEntry } from "../../src/lib/diary";
import { serializeConcept } from "../../src/server/okf";

function frontmatter(markdown: string) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(markdown);
  expect(match).not.toBeNull();
  const document = parseDocument(match![1], { uniqueKeys: true, version: "1.2" });
  expect(document.errors).toEqual([]);
  return document.toJS() as Record<string, unknown>;
}

describe("generated OKF concepts", () => {
  it("records standard fields, tags, and approved publication provenance", () => {
    const entry: DiaryEntry = {
      id: "11111111-1111-4111-8111-111111111111",
      slug: "first-project",
      title: 'First project: "a test"',
      kind: "project",
      body: "Built a working prototype.",
      eventName: null,
      entryDate: "2026-12-19",
      takeaways: ["A lesson"],
      feeling: "",
      tags: ["portfolio", "build:ship"],
      links: [{ label: "Project source", url: "https://example.com/project" }],
      photos: [],
    };
    const publishedAt = Date.parse("2026-12-20T10:20:30.000Z");
    const markdown = serializeConcept(entry, 2, publishedAt);
    const metadata = frontmatter(markdown);

    expect(metadata).toMatchObject({
      type: "project",
      title: entry.title,
      tags: entry.tags,
      generated: { by: "process:diary-publication", at: "2026-12-20T10:20:30.000Z" },
      sources: [{ resource: "https://example.com/project", title: "Project source" }],
      entry_id: entry.id,
      revision: 2,
    });
    expect(markdown).toContain("Built a working prototype.");
  });

  it("does not invent source material when an entry has no links", () => {
    const entry: DiaryEntry = {
      id: "22222222-2222-4222-8222-222222222222",
      slug: "memory",
      title: "Memory",
      entryDate: "2026-12-19",
      body: "A private thought made public.",
      eventName: null,
      takeaways: [],
      feeling: "",
      tags: [],
      links: [],
      photos: [],
    };
    const metadata = frontmatter(serializeConcept(entry, 1, 0));
    expect(metadata.type).toBe("DiaryEntry");
    expect(metadata.tags).toEqual([]);
    expect(metadata).not.toHaveProperty("sources");
  });
});
