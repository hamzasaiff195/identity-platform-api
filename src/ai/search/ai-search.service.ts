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

type AuthorizationPermission =
  | 'tenant.read'
  | 'tenant.update'
  | 'tenant.member.read'
  | 'tenant.member.add'
  | 'tenant.member.remove';

@Injectable()
export class AiSearchService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly authorizationService: AuthorizationService,

    @Inject(EMBEDDING_PROVIDER)
    private readonly embeddingProvider: EmbeddingProvider,
  ) {}

  // ==========================================================================
  // SEARCH
  // ==========================================================================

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

    // =========================================================================
    // SUPER ADMIN
    // =========================================================================

    const isSuperAdmin =
      await this.authorizationService.isSuperAdmin(requestingUserId);

    // =========================================================================
    // TENANT VALIDATION
    // =========================================================================

    if (!isSuperAdmin && !tenantId) {
      throw new BadRequestException('tenantId is required');
    }

    // =========================================================================
    // TENANT AUTHORIZATION
    // =========================================================================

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

    // =========================================================================
    // AUTHORIZATION INTENT
    // =========================================================================
    //
    // Examples:
    //
    // "Who can add members to a tenant?"
    //        ↓
    // tenant.member.add
    //
    // "Who can remove members?"
    //        ↓
    // tenant.member.remove
    //
    // "Who can view tenant members?"
    //        ↓
    // tenant.member.read
    //
    // If an authorization permission is detected, PostgreSQL filters the
    // candidate documents to roles that actually contain that permission.
    //
    // This is important because semantic similarity is NOT authorization.
    // =========================================================================

    const authorizationPermission =
      this.detectAuthorizationPermission(normalizedQuery);

    // =========================================================================
    // EMBEDDING
    // =========================================================================

    let embedding: number[];

    try {
      embedding = await this.embeddingProvider.embed(normalizedQuery);
    } catch (error) {
      console.error('AI EMBEDDING ERROR:', error);

      throw new InternalServerErrorException(
        'Failed to generate search embedding',
      );
    }

    if (!embedding.length) {
      throw new InternalServerErrorException(
        'Embedding provider returned an empty vector',
      );
    }

    const vector = `[${embedding.join(',')}]`;

    // =========================================================================
    // TENANT FILTER
    // =========================================================================

    const tenantCondition = tenantId
      ? Prisma.sql`
          AND d.tenant_id = ${tenantId}::uuid
        `
      : Prisma.empty;

    // =========================================================================
    // AUTHORIZATION FILTER
    // =========================================================================
    //
    // For authorization questions:
    //
    //   "Who can add members?"
    //
    // only ROLE documents containing:
    //
    //   tenant.member.add
    //
    // are eligible.
    //
    // This prevents semantically similar but unauthorized roles from being
    // returned.
    // =========================================================================

    const authorizationCondition = authorizationPermission
      ? Prisma.sql`
          AND d.source_type = 'ROLE'
          AND d.metadata->'permissions' ? ${authorizationPermission}
        `
      : Prisma.empty;

    // =========================================================================
    // CANDIDATE LIMIT
    // =========================================================================

    const candidateLimit = Math.min(Math.max(safeLimit * 5, 20), 100);

    // =========================================================================
    // SEARCH
    // =========================================================================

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

              ${authorizationCondition}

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

              ${authorizationCondition}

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

  // ==========================================================================
  // AUTHORIZATION INTENT DETECTION
  // ==========================================================================

  private detectAuthorizationPermission(
    query: string,
  ): AuthorizationPermission | null {
    const normalized = this.normalizeQuery(query);

    // =========================================================================
    // TENANT MEMBER REMOVE
    // =========================================================================
    //
    // DELETE API operation maps to:
    //
    // tenant.member.remove
    // =========================================================================

    if (
      this.matchesAny(normalized, [
        // delete
        'delete tenant member',
        'delete tenant members',
        'delete a tenant member',
        'delete the tenant member',

        'delete member from tenant',
        'delete members from tenant',
        'delete a member from tenant',
        'delete the member from tenant',

        'delete member from a tenant',
        'delete members from a tenant',
        'delete a member from a tenant',
        'delete the member from a tenant',

        'delete member from the tenant',
        'delete members from the tenant',
        'delete a member from the tenant',
        'delete the member from the tenant',

        // remove
        'remove tenant member',
        'remove tenant members',
        'remove a tenant member',
        'remove the tenant member',

        'remove member from tenant',
        'remove members from tenant',
        'remove a member from tenant',
        'remove the member from tenant',

        'remove member from a tenant',
        'remove members from a tenant',
        'remove a member from a tenant',
        'remove the member from a tenant',

        'remove member from the tenant',
        'remove members from the tenant',
        'remove a member from the tenant',
        'remove the member from the tenant',

        // who can
        'who can delete tenant member',
        'who can delete tenant members',
        'who can delete member from tenant',
        'who can delete members from tenant',
        'who can delete members from a tenant',
        'who can delete members from the tenant',

        'who can remove tenant member',
        'who can remove tenant members',
        'who can remove member from tenant',
        'who can remove members from tenant',
        'who can remove members from a tenant',
        'who can remove members from the tenant',
      ])
    ) {
      return 'tenant.member.remove';
    }

    // =========================================================================
    // TENANT MEMBER ADD
    // =========================================================================
    //
    // IMPORTANT:
    //
    // We explicitly support:
    //
    // "add members to a tenant"
    //
    // which was missing from your previous implementation.
    // =========================================================================

    if (
      this.matchesAny(normalized, [
        // add tenant member
        'add tenant member',
        'add tenant members',
        'add a tenant member',
        'add the tenant member',

        // add member to tenant
        'add member to tenant',
        'add members to tenant',
        'add a member to tenant',
        'add the member to tenant',

        // add member to a tenant
        'add member to a tenant',
        'add members to a tenant',
        'add a member to a tenant',
        'add the member to a tenant',

        // add member to the tenant
        'add member to the tenant',
        'add members to the tenant',
        'add a member to the tenant',
        'add the member to the tenant',

        // create
        'create tenant member',
        'create tenant members',

        'create member in tenant',
        'create members in tenant',

        'create member in a tenant',
        'create members in a tenant',

        'create member in the tenant',
        'create members in the tenant',

        // invite
        'invite tenant member',
        'invite tenant members',

        'invite member to tenant',
        'invite members to tenant',

        'invite a member to tenant',
        'invite members to a tenant',

        'invite member to a tenant',
        'invite members to a tenant',

        'invite member to the tenant',
        'invite members to the tenant',

        // who can
        'who can add tenant member',
        'who can add tenant members',

        'who can add member to tenant',
        'who can add members to tenant',

        'who can add a member to tenant',
        'who can add members to a tenant',

        'who can add member to a tenant',
        'who can add members to a tenant',

        'who can add member to the tenant',
        'who can add members to the tenant',

        'who can create tenant member',
        'who can create tenant members',

        'who can invite tenant member',
        'who can invite tenant members',

        'who can invite members to tenant',
        'who can invite members to a tenant',
        'who can invite members to the tenant',
      ])
    ) {
      return 'tenant.member.add';
    }

    // =========================================================================
    // TENANT MEMBER READ
    // =========================================================================

    if (
      this.matchesAny(normalized, [
        'read tenant member',
        'read tenant members',
        'read a tenant member',
        'read the tenant member',

        'read member from tenant',
        'read members from tenant',
        'read members in tenant',

        'read member from a tenant',
        'read members from a tenant',
        'read members in a tenant',

        'read member from the tenant',
        'read members from the tenant',
        'read members in the tenant',

        'view tenant member',
        'view tenant members',
        'view a tenant member',
        'view the tenant member',

        'view members in tenant',
        'view members in a tenant',
        'view members in the tenant',

        'see tenant member',
        'see tenant members',
        'see a tenant member',
        'see the tenant member',

        'see members in tenant',
        'see members in a tenant',
        'see members in the tenant',

        'list tenant members',
        'list the tenant members',

        'list members in tenant',
        'list members in a tenant',
        'list members in the tenant',

        'who can read tenant member',
        'who can read tenant members',

        'who can view tenant member',
        'who can view tenant members',

        'who can see tenant members',
        'who can list tenant members',
      ])
    ) {
      return 'tenant.member.read';
    }

    // =========================================================================
    // TENANT UPDATE
    // =========================================================================

    if (
      this.matchesAny(normalized, [
        'update tenant',
        'update the tenant',
        'update a tenant',

        'edit tenant',
        'edit the tenant',
        'edit a tenant',

        'change tenant',
        'change the tenant',
        'change a tenant',

        'modify tenant',
        'modify the tenant',
        'modify a tenant',

        'who can update tenant',
        'who can update the tenant',
        'who can update a tenant',

        'who can edit tenant',
        'who can edit the tenant',
        'who can edit a tenant',

        'who can modify tenant',
        'who can modify the tenant',
        'who can modify a tenant',
      ])
    ) {
      return 'tenant.update';
    }

    // =========================================================================
    // TENANT READ
    // =========================================================================

    if (
      this.matchesAny(normalized, [
        'read tenant',
        'read the tenant',
        'read a tenant',

        'view tenant',
        'view the tenant',
        'view a tenant',

        'see tenant',
        'see the tenant',
        'see a tenant',

        'tenant details',
        'tenant information',

        'who can read tenant',
        'who can read the tenant',
        'who can read a tenant',

        'who can view tenant',
        'who can view the tenant',
        'who can view a tenant',

        'who can see tenant',
        'who can see the tenant',
        'who can see a tenant',
      ])
    ) {
      return 'tenant.read';
    }

    return null;
  }

  // ==========================================================================
  // NORMALIZE QUERY
  // ==========================================================================

  private normalizeQuery(query: string): string {
    return query
      .toLowerCase()
      .replace(/[?!.,;:'"`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // ==========================================================================
  // MATCH HELPER
  // ==========================================================================

  private matchesAny(query: string, phrases: string[]): boolean {
    return phrases.some((phrase) => query.includes(phrase));
  }
}
