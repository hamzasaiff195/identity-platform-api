import type { AiSearchResult } from './search-result.type';

export type AiSearchResponse = {
  results: AiSearchResult[];

  intent: {
    type: 'AUTHORIZATION' | 'GENERAL';
    permission?: string;
  };

  message?: string;
};
