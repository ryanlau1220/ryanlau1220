// Shared by the Worker and the indexing scripts so every vector is built from the same text.
// Changing the model, its dimensions or the chunking changes the corpus version, which makes
// the Worker ignore the old index until `pnpm index` rebuilds it.
export const EMBEDDING_MODEL = "@cf/baai/bge-m3";
export const EMBEDDING_DIMENSIONS = 1024;
const WINDOW = 1200;
const STRIDE = 1000;

type Source = { id: string; title: string; section: string; content: string };
export type Chunk = {
  id: string;
  sourceId: string;
  chunkIndex: number;
  /** The part of the source's content this chunk covers. */
  content: string;
  /** What is embedded: the content with its source's title and section for context. */
  text: string;
};

/** Split each approved source into overlapping windows that fit the embedding model. */
export function chunkSources(sources: Source[]): Chunk[] {
  return sources.flatMap((source) => {
    const chunks: Chunk[] = [];
    for (let offset = 0, chunkIndex = 0; ; offset += STRIDE, chunkIndex++) {
      const content = source.content.slice(offset, offset + WINDOW);
      chunks.push({
        id: `${source.id}-${chunkIndex}`,
        sourceId: source.id,
        chunkIndex,
        content,
        text: `${source.title}\n${source.section}\n${content}`,
      });
      if (offset + WINDOW >= source.content.length) break;
    }
    return chunks;
  });
}

/** Identifies the exact chunks and model an index was built from. */
export async function corpusVersion(chunks: Chunk[]): Promise<string> {
  const data = new TextEncoder().encode(
    JSON.stringify([
      EMBEDDING_MODEL,
      EMBEDDING_DIMENSIONS,
      chunks.map(({ id, text }) => [id, text]),
    ]),
  );
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return [...digest.slice(0, 8)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const isEmbedding = (value: unknown): value is number[] =>
  Array.isArray(value) && value.length === EMBEDDING_DIMENSIONS && value.every(Number.isFinite);

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / Math.sqrt(normA * normB) : 0;
}
