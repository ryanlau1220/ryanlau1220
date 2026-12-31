import { env, WorkerEntrypoint } from "cloudflare:workers";
import { call, implement, ORPCError } from "@orpc/server";
import { diaryPublicContract } from "@workspace/api/diary";
import {
  type AgentKnowledgeService,
  type AgentSource,
  isPublicationId,
  isPublicationRef,
  type PortfolioKnowledgeService,
  type PortfolioNote,
  type PublicationRef,
} from "@workspace/knowledge";
import { DIARY_PASSAGE_LENGTH, isEmbedding } from "@workspace/knowledge/embeddings";
import { normalizeKnowledgeTerms } from "@workspace/knowledge/tools";
import type { DiaryEntry } from "../lib/diary";
import { formatKnowledgeBody, OKF_VERSION } from "./okf";
import { vectorPublicationRef } from "./vector-sync";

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

function toAgentSource(row: ApprovedRow, terms?: string[]): AgentSource {
  const entry = JSON.parse(row.snapshot) as DiaryEntry;
  const text = formatKnowledgeBody(entry);
  const lower = text.toLowerCase();
  const hits = (terms ?? []).map((word) => lower.indexOf(word)).filter((offset) => offset >= 0);
  const start = hits.length ? Math.max(0, Math.min(...hits) - 160) : 0;
  const body = terms ? text.slice(start, start + DIARY_PASSAGE_LENGTH) : text;
  return {
    id: row.entry_id,
    revision: row.revision,
    title: entry.title,
    date: entry.entryDate,
    body,
  };
}

export class PortfolioKnowledge extends WorkerEntrypoint implements PortfolioKnowledgeService {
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

export class AgentKnowledge extends WorkerEntrypoint implements AgentKnowledgeService {
  async searchAgentKnowledge(terms: string[], embedding?: number[]) {
    if (!Array.isArray(terms)) return [];
    const tokens = normalizeKnowledgeTerms(terms);
    if (!tokens.length) return [];
    const query = tokens.map((token) => `"${token}"`).join(" OR ");
    const [keyword, semantic] = await Promise.all([
      this.env.DIARY_DB.prepare(`
        SELECT p.entry_id, p.revision, p.snapshot, p.diary_slug
        ${activeDocuments}
        JOIN knowledge_fts ON knowledge_fts.rowid = d.rowid
        WHERE p.agent = 1 AND knowledge_fts MATCH ?
        ORDER BY bm25(knowledge_fts), p.published_at DESC, p.entry_id
        LIMIT 5
      `)
        .bind(query)
        .all<ApprovedRow>(),
      this.#semanticMatches(embedding),
    ]);
    const fused = new Map<string, { row: ApprovedRow; rank: number }>();
    for (const list of [keyword.results, semantic]) {
      list.forEach((row, index) => {
        const oldRank = fused.get(row.entry_id)?.rank ?? 0;
        fused.set(row.entry_id, { row, rank: oldRank + 1 / (20 + index + 1) });
      });
    }
    return [...fused.values()]
      .sort((first, second) => second.rank - first.rank)
      .slice(0, 3)
      .map(({ row }) => toAgentSource(row, tokens));
  }

  async #semanticMatches(embedding?: number[]): Promise<ApprovedRow[]> {
    if (!this.env.DIARY_VECTOR || !isEmbedding(embedding)) return [];
    try {
      const { matches } = await this.env.DIARY_VECTOR.query(embedding, { topK: 8 });
      const refs = matches
        .filter(({ score }) => score >= 0.4)
        .flatMap(({ id }) => vectorPublicationRef(id) ?? []);
      if (!refs.length) return [];
      const filter = refs.map(() => "(p.entry_id = ? AND p.revision = ?)").join(" OR ");
      const { results } = await this.env.DIARY_DB.prepare(`
        SELECT p.entry_id, p.revision, p.snapshot, p.diary_slug ${activeDocuments}
        WHERE p.agent = 1 AND (${filter})
      `)
        .bind(...refs.flatMap(({ id, revision }) => [id, revision]))
        .all<ApprovedRow>();
      const authorized = new Map(results.map((row) => [`${row.entry_id}:${row.revision}`, row]));
      return refs.flatMap(({ id, revision }) => authorized.get(`${id}:${revision}`) ?? []);
    } catch {
      return [];
    }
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

const publicProcedures = implement(diaryPublicContract);

const readIndex = publicProcedures.readDiaryKnowledgeIndex.handler(async () => {
  const { results } = await env.DIARY_DB.prepare(`
    SELECT p.entry_id, p.diary_slug ${activeDocuments}
    WHERE p.diary_slug IS NOT NULL ORDER BY p.published_at DESC, p.entry_id LIMIT 100
  `).all<Pick<ApprovedRow, "entry_id" | "diary_slug">>();
  const links = results.map((entry) => `* [${entry.diary_slug}](${entry.entry_id}.md)`);
  return `---\nokf_version: "${OKF_VERSION}"\ntitle: "Diary knowledge"\ndescription: "Publicly approved Diary entries."\n---\n\n# Diary knowledge\n\n${links.join("\n")}\n`;
});

const readConcept = publicProcedures.readDiaryKnowledge.handler(async ({ input: { id } }) => {
  const document = await env.DIARY_DB.prepare(`
    SELECT d.markdown ${activeDocuments} WHERE d.entry_id = ? AND p.diary_slug IS NOT NULL
  `)
    .bind(id)
    .first<string>("markdown");
  if (!document) throw new ORPCError("NOT_FOUND");
  return document;
});

export async function readPublicKnowledge(path: string) {
  const headers = { "Content-Type": "text/markdown; charset=utf-8" };
  const id = path.endsWith(".md") ? path.slice(0, -3) : "";
  if (path === "index.md") return new Response(await call(readIndex, undefined), { headers });
  if (isPublicationId(id)) {
    try {
      return new Response(await call(readConcept, { id }), { headers });
    } catch (error) {
      if (!(error instanceof ORPCError && error.code === "NOT_FOUND")) throw error;
    }
  }
  return new Response("Not found.", { status: 404, headers });
}
