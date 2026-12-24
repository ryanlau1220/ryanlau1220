import { type AgentKnowledgeService, isPublicationRef, type PublicationRef } from "./index";

export const MAX_KNOWLEDGE_TERMS = 8;

const termPattern = /^[\p{L}\p{N}+#.-]{2,40}$/u;

export function normalizeKnowledgeTerms(terms: string[]): string[] {
  return [
    ...new Set(
      terms
        .slice(0, MAX_KNOWLEDGE_TERMS)
        .filter((term) => typeof term === "string" && termPattern.test(term))
        .map((term) => term.toLowerCase()),
    ),
  ];
}

export function knowledgeSearchTerms(query: string): string[] {
  return normalizeKnowledgeTerms(query.match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu) ?? []);
}

export function searchApprovedKnowledge(
  service: AgentKnowledgeService,
  terms: string[],
  embedding?: number[],
) {
  const normalized = normalizeKnowledgeTerms(terms);
  return normalized.length
    ? service.searchAgentKnowledge(normalized, embedding)
    : Promise.resolve([]);
}

export function readApprovedKnowledge(service: AgentKnowledgeService, ref: PublicationRef) {
  return isPublicationRef(ref) ? service.getAgentSource(ref) : Promise.resolve(null);
}
