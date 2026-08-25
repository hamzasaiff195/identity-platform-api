import { Inject, Injectable, Logger } from '@nestjs/common';

import { createHash } from 'crypto';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';

import {
  EMBEDDING_PROVIDER,
  type EmbeddingProvider,
} from '../embeddings/embedding.interface';

import { AiDocumentService } from './ai-document.service';
import { DocumentChunkerService } from './document-chunker.service';

@Injectable()
export class DocumentIndexerService {
  private readonly logger = new Logger(DocumentIndexerService.name);

  constructor(
    private readonly prisma: PrismaService,

    private readonly aiDocumentService: AiDocumentService,

    private readonly chunker: DocumentChunkerService,

    @Inject(EMBEDDING_PROVIDER)
    private readonly embeddingProvider: EmbeddingProvider,
  ) {}

  async indexDocument(input: {
    tenantId: string;
    sourceType: string;
    sourceId: string;
    content: string;
    metadata?: Prisma.InputJsonValue;
  }) {
    const contentHash = this.hash(input.content);

    const document = await this.aiDocumentService.upsertDocument({
      tenantId: input.tenantId,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      content: input.content,
      contentHash,
      metadata: input.metadata,
    });

    await this.aiDocumentService.deleteChunks(document.id);

    const chunks = this.chunker.chunk(input.content);

    for (const chunk of chunks) {
      await this.indexChunk({
        documentId: document.id,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        tokenCount: chunk.tokenCount,
        metadata: input.metadata,
      });
    }

    this.logger.log(
      `Indexed ${input.sourceType}:${input.sourceId} (${chunks.length} chunks)`,
    );

    return {
      documentId: document.id,
      chunks: chunks.length,
    };
  }

  private async indexChunk(input: {
    documentId: string;
    chunkIndex: number;
    content: string;
    tokenCount: number;
    metadata?: Prisma.InputJsonValue;
  }) {
    const embedding = await this.embeddingProvider.embed(input.content);

    const embeddingVector = `[${embedding.join(',')}]`;

    const contentHash = this.hash(input.content);

    await this.prisma.$executeRaw(
      Prisma.sql`
          INSERT INTO ai_document_chunks (
            id,
            document_id,
            chunk_index,
            content,
            content_hash,
            metadata,
            "searchVector",
            embedding,
            token_count,
            created_at,
            updated_at
          )
          VALUES (
            gen_random_uuid(),
            ${input.documentId}::uuid,
            ${input.chunkIndex},
            ${input.content},
            ${contentHash},
            ${input.metadata ?? Prisma.JsonNull}::jsonb,
  
            to_tsvector(
              'english',
              ${input.content}
            ),
  
            ${embeddingVector}::vector,
  
            ${input.tokenCount},
  
            NOW(),
            NOW()
          )
        `,
    );
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }
}
