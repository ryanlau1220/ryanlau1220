import { createHash } from "node:crypto";
import { call, implement, ORPCError } from "@orpc/server";
import { agentPublicContract } from "@workspace/api/agent";
import { diarySourcePath } from "@workspace/api/agent-protocol";
import { type AgentKnowledgeService, isPublicationRef } from "@workspace/knowledge";
import { readApprovedKnowledge, searchApprovedKnowledge } from "@workspace/knowledge/tools";
import { type Evidence, searchTerms } from "../evidence";

export const DIARY_SOURCE_PATH = diarySourcePath;

export async function retrieveDiaryEvidence(
  service: AgentKnowledgeService | undefined,
  question: string,
  priorQuestion: string,
  embedding?: number[],
): Promise<Evidence[]> {
  if (!service) return [];
  const query = searchTerms(question);
  const words = [
    ...new Set([...query, ...(query.length < 3 ? searchTerms(priorQuestion) : [])]),
  ].slice(0, 8);
  if (!words.length) return [];
  try {
    const sources = await searchApprovedKnowledge(service, words, embedding);
    return sources.slice(0, 2).map((source) => {
      const content = source.body.slice(0, 2200);
      return {
        id: `diary-${source.id}-${source.revision}`,
        title: source.title,
        section: `Diary · ${source.date}`,
        content,
        url: `${DIARY_SOURCE_PATH}${source.id}/${source.revision}`,
        hash: createHash("sha256").update(content).digest("hex").slice(0, 12),
        publication: { id: source.id, revision: source.revision },
      };
    });
  } catch {
    return [];
  }
}

/** Recheck every source shown to the model before releasing its answer or evidence. */
export async function verifyDiaryEvidence(
  service: AgentKnowledgeService | undefined,
  evidence: Evidence[],
) {
  const publications = evidence.flatMap(({ publication }) => (publication ? [publication] : []));
  if (!publications.length) return true;
  try {
    return (await service?.verifyAgentSources(publications)) === true;
  } catch {
    return false;
  }
}

const readCitation = implement(agentPublicContract.readAgentDiarySource)
  .$context<{ service: AgentKnowledgeService | undefined }>()
  .handler(async ({ input, context: { service } }) => {
    const source = service && (await readApprovedKnowledge(service, input));
    if (!source) throw new ORPCError("NOT_FOUND");
    return `${source.title}\n\n${source.body}\n`;
  });

export async function handleDiaryCitation(
  path: string,
  service: AgentKnowledgeService | undefined,
) {
  if (!path.startsWith(DIARY_SOURCE_PATH)) return;
  const headers = {
    "Cache-Control": "no-store",
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  };
  const [id, version, ...rest] = path.slice(DIARY_SOURCE_PATH.length).split("/");
  const ref = { id, revision: Number(version) };
  if (!rest.length && version === String(ref.revision) && isPublicationRef(ref)) {
    try {
      return new Response(await call(readCitation, ref, { context: { service } }), { headers });
    } catch (error) {
      if (!(error instanceof ORPCError && error.code === "NOT_FOUND"))
        return new Response("Source temporarily unavailable.", { status: 503, headers });
    }
  }
  return new Response("Source not found.", { status: 404, headers });
}
