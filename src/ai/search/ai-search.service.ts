import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';

import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { AuthorizationService } from '../../authorization/authorization.service';

import {
  EMBEDDING_PROVIDER,
  type EmbeddingProvider,
} from '../embeddings/embedding.interface';

import type { AiSearchResult } from './types/search-result.type';

@Injectable()
export class AiSearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorizationService: AuthorizationService,

    @Inject(EMBEDDING_PROVIDER)
    private readonly embeddingProvider: EmbeddingProvider,
  ) {}

  async search(
    requestingUserId: string,
    query: string,
    tenantId?: string,
    limit = 10,
  ): Promise<AiSearchResult[]> {
    const normalizedQuery = query.trim();

    if (!normalizedQuery) {
      return [];
    }

    const safeLimit = Math.min(Math.max(limit, 1), 50);

    // ----------------------------------------------------------
    // SYSTEM ROLE CHECK
    // ----------------------------------------------------------

    const isSuperAdmin =
      await this.authorizationService.isSuperAdmin(requestingUserId);

    // ----------------------------------------------------------
    // TENANT RESOLUTION
    // ----------------------------------------------------------

    if (!isSuperAdmin && !tenantId) {
      throw new BadRequestException('tenantId is required');
    }

    // ----------------------------------------------------------
    // NORMAL USER TENANT AUTHORIZATION
    // ----------------------------------------------------------

    if (!isSuperAdmin && tenantId) {
      const canAccessTenant = await this.authorizationService.canAccessTenant(
        requestingUserId,
        tenantId,
        'tenant.read',
      );

      if (!canAccessTenant) {
        throw new ForbiddenException('You do not have access to this tenant');
      }
    }

    // ----------------------------------------------------------
    // EMBEDDING
    // ----------------------------------------------------------

    const embedding = await this.embeddingProvider.embed(normalizedQuery);

    const vector = `[${embedding.join(',')}]`;

    // ----------------------------------------------------------
    // TENANT FILTER
    //
    // Super admin without tenantId:
    //     no tenant filter
    //
    // Super admin with tenantId:
    //     filter requested tenant
    //
    // Normal user:
    //     tenantId is guaranteed above
    // ----------------------------------------------------------

    const tenantCondition = tenantId
      ? Prisma.sql`
            AND d.tenant_id = ${tenantId}::uuid
          `
      : Prisma.empty;

    // ----------------------------------------------------------
    // SEARCH
    // ----------------------------------------------------------

    try {
      const results = await this.prisma.$queryRaw<AiSearchResult[]>(
        Prisma.sql`
            WITH semantic_results AS (
              SELECT
                c.id,
                c.document_id AS "documentId",
                c.chunk_index AS "chunkIndex",
                c.content,
                c.metadata AS "chunkMetadata",
                d.source_type AS "sourceType",
                d.source_id AS "sourceId",
                d.metadata AS "documentMetadata",
  
                1 - (
                  c.embedding <=> ${vector}::vector
                ) AS "semanticScore"
  
              FROM ai_document_chunks c
  
              INNER JOIN ai_documents d
                ON d.id = c.document_id
  
              WHERE
                c.embedding IS NOT NULL
                ${tenantCondition}
  
              ORDER BY
                c.embedding <=> ${vector}::vector
  
              LIMIT ${safeLimit}
            ),
  
            keyword_results AS (
              SELECT
                c.id,
  
                ts_rank_cd(
                  c."searchVector",
                  websearch_to_tsquery(
                    'english',
                    ${normalizedQuery}
                  )
                ) AS "keywordScore"
  
              FROM ai_document_chunks c
  
              INNER JOIN ai_documents d
                ON d.id = c.document_id
  
              WHERE
                c."searchVector" @@
                websearch_to_tsquery(
                  'english',
                  ${normalizedQuery}
                )
  
                ${tenantCondition}
  
              ORDER BY
                "keywordScore" DESC
  
              LIMIT ${safeLimit}
            )
  
            SELECT
              s.id,
              s."documentId",
              s."chunkIndex",
              s.content,
              s."chunkMetadata",
              s."sourceType",
              s."sourceId",
              s."documentMetadata",
  
              COALESCE(
                s."semanticScore",
                0
              )::float AS "semanticScore",
  
              COALESCE(
                k."keywordScore",
                0
              )::float AS "keywordScore",
  
              (
                COALESCE(s."semanticScore", 0) * 0.7
                +
                COALESCE(k."keywordScore", 0) * 0.3
              )::float AS "hybridScore"
  
            FROM semantic_results s
  
            LEFT JOIN keyword_results k
              ON k.id = s.id
  
            ORDER BY
              "hybridScore" DESC
  
            LIMIT ${safeLimit}
          `,
      );

      return results;
    } catch (error) {
      console.error('AI SEARCH ERROR:', error);

      throw new InternalServerErrorException('AI search failed');
    }
  }
}
