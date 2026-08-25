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

    // ========================================================================
    // SYSTEM ROLE
    // ========================================================================

    const isSuperAdmin =
      await this.authorizationService.isSuperAdmin(requestingUserId);

    // ========================================================================
    // TENANT VALIDATION
    // ========================================================================

    if (!isSuperAdmin && !tenantId) {
      throw new BadRequestException('tenantId is required');
    }

    // ========================================================================
    // TENANT AUTHORIZATION
    // ========================================================================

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

    // ========================================================================
    // EMBEDDING
    // ========================================================================

    const embedding = await this.embeddingProvider.embed(normalizedQuery);

    const vector = `[${embedding.join(',')}]`;

    // ========================================================================
    // TENANT FILTER
    // ========================================================================

    const tenantCondition = tenantId
      ? Prisma.sql`
          AND d.tenant_id = ${tenantId}::uuid
        `
      : Prisma.empty;

    // ========================================================================
    // CANDIDATES
    // ========================================================================

    const candidateLimit = Math.min(Math.max(safeLimit * 5, 20), 100);

    try {
      const results = await this.prisma.$queryRaw<AiSearchResult[]>(
        Prisma.sql`
          WITH semantic_candidates AS (
            SELECT
              c.id,
              c.document_id AS "documentId",
              c.chunk_index AS "chunkIndex",
              c.content,
              c.metadata AS "chunkMetadata",
      
              d.source_type AS "sourceType",
              d.source_id AS "sourceId",
              d.metadata AS "documentMetadata",
      
              GREATEST(
                0,
                LEAST(
                  1,
                  1 - (c.embedding <=> ${vector}::vector)
                )
              )::float AS "semanticScore"
      
            FROM ai_document_chunks c
      
            INNER JOIN ai_documents d
              ON d.id = c.document_id
      
            WHERE
              c.embedding IS NOT NULL
              ${tenantCondition}
      
            ORDER BY
              c.embedding <=> ${vector}::vector
      
            LIMIT ${candidateLimit}
          ),
      
          keyword_raw AS (
            SELECT
              c.id,
      
              ts_rank_cd(
                c."searchVector",
                websearch_to_tsquery(
                  'english',
                  ${normalizedQuery}
                )
              )::float AS "rawKeywordScore"
      
            FROM ai_document_chunks c
      
            INNER JOIN ai_documents d
              ON d.id = c.document_id
      
            WHERE
              c."searchVector" IS NOT NULL
      
              AND c."searchVector" @@
                websearch_to_tsquery(
                  'english',
                  ${normalizedQuery}
                )
      
              ${tenantCondition}
      
            ORDER BY
              "rawKeywordScore" DESC
      
            LIMIT ${candidateLimit}
          ),
      
          keyword_candidates AS (
            SELECT
              id,
      
              CASE
                WHEN MAX("rawKeywordScore") OVER () > 0
                THEN
                  "rawKeywordScore"
                  /
                  MAX("rawKeywordScore") OVER ()
                ELSE 0
              END::float AS "keywordScore"
      
            FROM keyword_raw
          ),
      
          candidates AS (
            SELECT id
            FROM semantic_candidates
      
            UNION
      
            SELECT id
            FROM keyword_candidates
          ),
      
          combined AS (
            SELECT
              c.id,
              c.document_id AS "documentId",
              c.chunk_index AS "chunkIndex",
              c.content,
              c.metadata AS "chunkMetadata",
      
              d.source_type AS "sourceType",
              d.source_id AS "sourceId",
              d.metadata AS "documentMetadata",
      
              COALESCE(
                s."semanticScore",
                0
              )::float AS "semanticScore",
      
              COALESCE(
                k."keywordScore",
                0
              )::float AS "keywordScore"
      
            FROM candidates candidate
      
            INNER JOIN ai_document_chunks c
              ON c.id = candidate.id
      
            INNER JOIN ai_documents d
              ON d.id = c.document_id
      
            LEFT JOIN semantic_candidates s
              ON s.id = c.id
      
            LEFT JOIN keyword_candidates k
              ON k.id = c.id
          )
      
          SELECT
            id,
            "documentId",
            "chunkIndex",
            content,
      
            "sourceType",
            "sourceId",
      
            "chunkMetadata",
            "documentMetadata",
      
            /*
             * Structured UI data.
             *
             * The document metadata is the canonical source
             * for ROLE / TENANT structured data.
             */
            "documentMetadata" AS data,
      
            "semanticScore",
            "keywordScore",
      
            (
              ("semanticScore" * 0.70)
              +
              ("keywordScore" * 0.30)
            )::float AS "hybridScore"
      
          FROM combined
      
          ORDER BY
            "hybridScore" DESC,
            "semanticScore" DESC,
            "keywordScore" DESC
      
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
