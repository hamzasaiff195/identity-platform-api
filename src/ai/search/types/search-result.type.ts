export interface AiSearchResult {
  id: string;

  documentId: string;

  chunkIndex: number;

  content: string;

  chunkMetadata: unknown;

  sourceType: string;

  sourceId: string;

  documentMetadata: unknown;

  semanticScore: number;

  keywordScore: number;

  hybridScore: number;
}
