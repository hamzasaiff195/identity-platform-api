export type AiSearchResult = {
  id: string;

  documentId: string;

  chunkIndex: number;

  content: string;

  sourceType: string;

  sourceId: string;

  chunkMetadata: unknown;

  documentMetadata: unknown;

  /**
   * Structured source data used by the frontend.
   */
  data: unknown;

  semanticScore: number;

  keywordScore: number;

  hybridScore: number;
};
