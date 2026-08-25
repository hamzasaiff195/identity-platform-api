import { Module } from '@nestjs/common';

import { EMBEDDING_PROVIDER } from './embeddings/embedding.interface';

import { OllamaEmbeddingProvider } from './embeddings/ollama-embedding.provider';

import { AiDocumentService } from './documents/ai-document.service';
import { DocumentChunkerService } from './documents/document-chunker.service';
import { DocumentIndexerService } from './documents/document-indexer.service';

import { AiIndexingController } from './indexing/ai-indexing.controller';
import { AiIndexingService } from './indexing/ai-indexing.service';

import { AiSearchModule } from './search/ai-search.module';

@Module({
  imports: [AiSearchModule],

  controllers: [AiIndexingController],

  providers: [
    OllamaEmbeddingProvider,

    {
      provide: EMBEDDING_PROVIDER,
      useExisting: OllamaEmbeddingProvider,
    },

    AiDocumentService,
    DocumentChunkerService,
    DocumentIndexerService,
    AiIndexingService,
  ],

  exports: [
    EMBEDDING_PROVIDER,
    AiDocumentService,
    DocumentChunkerService,
    DocumentIndexerService,
  ],
})
export class AiModule {}
