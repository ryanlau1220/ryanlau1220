export const EMBEDDING_MODEL = "@cf/baai/bge-m3";
export const EMBEDDING_DIMENSIONS = 1024;
export const DIARY_PASSAGE_LENGTH = 2200;

export const isEmbedding = (value: unknown): value is number[] =>
  Array.isArray(value) && value.length === EMBEDDING_DIMENSIONS && value.every(Number.isFinite);
