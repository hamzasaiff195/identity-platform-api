import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';

export interface CreateAiDocumentInput {
  tenantId: string;
  sourceType: string;
  sourceId: string;
  content: string;
  contentHash: string;
  metadata?: Prisma.InputJsonValue;
}

@Injectable()
export class AiDocumentService {
  constructor(private readonly prisma: PrismaService) {}

  async upsertDocument(input: CreateAiDocumentInput) {
    return this.prisma.aiDocument.upsert({
      where: {
        tenantId_sourceType_sourceId: {
          tenantId: input.tenantId,
          sourceType: input.sourceType,
          sourceId: input.sourceId,
        },
      },

      create: {
        tenantId: input.tenantId,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        content: input.content,
        contentHash: input.contentHash,
        ...(input.metadata !== undefined && {
          metadata: input.metadata,
        }),
      },

      update: {
        content: input.content,
        contentHash: input.contentHash,
        ...(input.metadata !== undefined && {
          metadata: input.metadata,
        }),
      },
    });
  }

  async deleteChunks(documentId: string) {
    await this.prisma.aiDocumentChunk.deleteMany({
      where: {
        documentId,
      },
    });
  }
}
