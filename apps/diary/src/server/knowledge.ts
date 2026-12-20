import { env, WorkerEntrypoint } from "cloudflare:workers";
import {
  type AgentKnowledgeService,
  type AgentSource,
  isPublicationId,
  isPublicationRef,
  type PortfolioKnowledgeService,
  type PortfolioNote,
  type PublicationRef,
} from "@ryanlau/knowledge";
import type { DiaryEntry } from "../lib/diary";
import { formatKnowledgeBody, OKF_VERSION } from "./okf";

interface ApprovedRow {
  entry_id: string;
  revision: number;
  snapshot: string;
  diary_slug: string | null;
}

const activeDocuments = `
  FROM knowledge_documents AS d
  JOIN publications AS p ON p.entry_id = d.entry_id AND p.revision = d.revision
`;

function toAgentSource(row: ApprovedRow): AgentSource {
  const entry = JSON.parse(row.snapshot) as DiaryEntry;
  return {
    id: row.entry_id,
    revision: row.revision,
    title: entry.title,
    date: entry.entryDate,
    body: formatKnowledgeBody(entry),
  };
}

export class PortfolioKnowledge extends WorkerEntrypoint<Env> implements PortfolioKnowledgeService {
  async listPortfolioKnowledge(): Promise<PortfolioNote[]> {
    const { results } = await this.env.DIARY_DB.prepare(`
      SELECT p.entry_id, p.revision, p.snapshot, p.diary_slug ${activeDocuments}
      WHERE p.portfolio = 1
      ORDER BY json_extract(p.snapshot, '$.entryDate') DESC, p.entry_id
      LIMIT 6
    `).all<ApprovedRow>();
    return results.map((row) => {
      const entry = JSON.parse(row.snapshot) as DiaryEntry;
      const excerpt =
        entry.takeaways[0] ||
        entry.body?.split(/\n\s*\n/, 1)[0] ||
        entry.eventName ||
        entry.feeling;
      return {
        id: row.entry_id,
        revision: row.revision,
        title: entry.title,
        date: entry.entryDate,
        summary: excerpt.length > 380 ? `${excerpt.slice(0, 379).trimEnd()}…` : excerpt,
        diarySlug: row.diary_slug,
      };
    });
  }
}

export class AgentKnowledge extends WorkerEntrypoint<Env> implements AgentKnowledgeService {
  async searchAgentKnowledge(terms: string[]) {
    if (!Array.isArray(terms)) return [];
    const tokens = [
      ...new Set(
        terms
          .slice(0, 8)
          .filter((token) => typeof token === "string" && /^[\p{L}\p{N}+#.-]{2,40}$/u.test(token))
          .map((token) => token.toLowerCase()),
      ),
    ];
    if (!tokens.length) return [];
    const score = tokens.map(() => "(instr(lower(d.search_text), ?) > 0)").join(" + ");
    const { results } = await this.env.DIARY_DB.prepare(`
      SELECT p.entry_id, p.revision, p.snapshot, p.diary_slug, (${score}) AS score
      ${activeDocuments}
      WHERE p.agent = 1 AND score > 0
      ORDER BY score DESC, p.published_at DESC, p.entry_id
      LIMIT 3
    `)
      .bind(...tokens)
      .all<ApprovedRow>();
    return results.map(toAgentSource);
  }

  async getAgentSource(ref: PublicationRef) {
    if (!isPublicationRef(ref)) return null;
    const row = await this.env.DIARY_DB.prepare(`
      SELECT p.entry_id, p.revision, p.snapshot, p.diary_slug ${activeDocuments}
      WHERE p.agent = 1 AND p.entry_id = ? AND p.revision = ?
    `)
      .bind(ref.id, ref.revision)
      .first<ApprovedRow>();
    return row ? toAgentSource(row) : null;
  }

  async verifyAgentSources(refs: PublicationRef[]) {
    if (!Array.isArray(refs) || refs.length > 5 || !refs.every(isPublicationRef)) return false;
    if (!refs.length) return true;
    const filter = refs.map(() => "(p.entry_id = ? AND p.revision = ?)").join(" OR ");
    const count = await this.env.DIARY_DB.prepare(`
      SELECT count(*) AS total ${activeDocuments}
      WHERE p.agent = 1 AND (${filter})
    `)
      .bind(...refs.flatMap(({ id, revision }) => [id, revision]))
      .first<number>("total");
    return count === refs.length;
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
  if (isPublicationId(id)) {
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
