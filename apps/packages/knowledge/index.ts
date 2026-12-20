export interface PublicationRef {
  id: string;
  revision: number;
}

export interface PortfolioNote extends PublicationRef {
  title: string;
  date: string;
  summary: string;
  diarySlug: string | null;
}

export interface AgentSource extends PublicationRef {
  title: string;
  date: string;
  body: string;
}

export interface PortfolioKnowledgeService {
  listPortfolioKnowledge(): Promise<PortfolioNote[]>;
}

export interface AgentKnowledgeService {
  searchAgentKnowledge(terms: string[], embedding?: number[]): Promise<AgentSource[]>;
  getAgentSource(ref: PublicationRef): Promise<AgentSource | null>;
  verifyAgentSources(refs: PublicationRef[]): Promise<boolean>;
}

export function isPublicationId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
  );
}

export function isPublicationRef(value: unknown): value is PublicationRef {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    isPublicationId(value.id) &&
    "revision" in value &&
    typeof value.revision === "number" &&
    Number.isSafeInteger(value.revision) &&
    value.revision > 0
  );
}
