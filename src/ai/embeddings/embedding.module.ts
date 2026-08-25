import { Module } from '@nestjs/common';

import { EMBEDDING_PROVIDER } from './embedding.interface';
import { OllamaEmbeddingProvider } from './ollama-embedding.provider';

@Module({
  providers: [
    OllamaEmbeddingProvider,
    {
      provide: EMBEDDING_PROVIDER,
      useExisting: OllamaEmbeddingProvider,
    },
  ],
  exports: [EMBEDDING_PROVIDER],
})
export class EmbeddingModule {}
