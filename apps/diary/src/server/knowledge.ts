import { env, WorkerEntrypoint } from "cloudflare:workers";
import type { DiaryEntry } from "../lib/diary";
import { formatKnowledgeBody, OKF_VERSION } from "./okf";

const IDENTIFIER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface ApprovedRow {
  entry_id: string;
  revision: number;
  snapshot: string;
  diary_slug: string | null;
}

function knowledgeRecord(row: ApprovedRow) {
  const entry = JSON.parse(row.snapshot) as DiaryEntry;
  return {
    id: row.entry_id,
    revision: row.revision,
    title: entry.title,
    date: entry.entryDate,
    eventName: entry.eventName,
    body: formatKnowledgeBody(entry),
    links: entry.links,
    diarySlug: row.diary_slug,
  };
}

const activeDocuments = `
  FROM knowledge_documents AS d
  JOIN publications AS p ON p.entry_id = d.entry_id AND p.revision = d.revision
`;

/** Available through a Worker service binding, with separate scopes for each consumer. */
export class PortfolioKnowledge extends WorkerEntrypoint<Env> {
  async listPortfolioKnowledge() {
    const { results } = await this.env.DIARY_DB.prepare(`
      SELECT p.entry_id, p.revision, p.snapshot, p.diary_slug ${activeDocuments}
      WHERE p.portfolio = 1
      ORDER BY json_extract(p.snapshot, '$.entryDate') DESC, p.entry_id
      LIMIT 20
    `).all<ApprovedRow>();
    return results.map(knowledgeRecord);
  }
}

export class AgentKnowledge extends WorkerEntrypoint<Env> {
  async searchAgentKnowledge(query: string) {
    const words =
      typeof query === "string"
        ? query
            .slice(0, 500)
            .toLowerCase()
            .match(/[\p{L}\p{N}]{3,}/gu)
        : null;
    const tokens = [...new Set(words)].slice(0, 8);
    if (!tokens.length) return [];
    const score = tokens.map(() => "(instr(lower(d.search_text), ?) > 0)").join(" + ");
    const { results } = await this.env.DIARY_DB.prepare(`
      SELECT p.entry_id, p.revision, p.snapshot, p.diary_slug, (${score}) AS score
      ${activeDocuments}
      WHERE p.agent = 1 AND score > 0
      ORDER BY score DESC, p.published_at DESC, p.entry_id
      LIMIT 5
    `)
      .bind(...tokens)
      .all<ApprovedRow>();
    return results.map(knowledgeRecord);
  }
}

export async function readPublicKnowledge(path: string) {
  const headers = { "Content-Type": "text/markdown; charset=utf-8" };
  const db = env.DIARY_DB;
  if (path === "index.md") {
    const { results } = await db
      .prepare(`
      SELECT p.entry_id, p.diary_slug ${activeDocuments}
      WHERE p.diary_slug IS NOT NULL ORDER BY p.published_at DESC, p.entry_id LIMIT 100
    `)
      .all<Pick<ApprovedRow, "entry_id" | "diary_slug">>();
    const links = results.map((entry) => `* [${entry.diary_slug}](${entry.entry_id}.md)`);
    return new Response(
      `---\nokf_version: "${OKF_VERSION}"\n---\n\n# Diary knowledge\n\n${links.join("\n")}\n`,
      { headers },
    );
  }
  const id = path.endsWith(".md") ? path.slice(0, -3) : "";
  if (IDENTIFIER.test(id)) {
    const document = await db
      .prepare(`
      SELECT d.markdown ${activeDocuments} WHERE d.entry_id = ? AND p.diary_slug IS NOT NULL
    `)
      .bind(id)
      .first<string>("markdown");
    if (document) return new Response(document, { headers });
  }
  return new Response("Not found.", { status: 404 });
}
