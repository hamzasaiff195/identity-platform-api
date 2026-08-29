export type AiSearchMetadata = {
  type?: string;

  tenantId?: string;
  tenantName?: string;
  tenantSlug?: string;

  roleId?: string;
  roleName?: string;
  roleSlug?: string;
  roleScope?: string;

  description?: string;

  permissions?: string[];

  capabilities?: string[];
};

export type AiSearchResult = {
  id: string;

  documentId: string;

  chunkIndex: number;

  content: string;

  sourceType: string;

  sourceId: string;

  chunkMetadata: AiSearchMetadata;

  documentMetadata: AiSearchMetadata;

  /**
   * Structured source data used by the frontend.
   */
  data: AiSearchMetadata;

  semanticScore: number;

  keywordScore: number;

  hybridScore: number;
};
