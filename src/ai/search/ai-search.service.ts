import {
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

/* ========================================================================= */
/* TYPES                                                                     */
/* ========================================================================= */

type SearchIntent =
  | {
      type: 'AUTHORIZATION';
      permission: string;
    }
  | {
      type: 'RESOURCE_AUTHORIZATION';
      permission: string;
      resourceType: string;
      resourceId: string;
    }
  | {
      type: 'GENERAL';
    };

/* ========================================================================= */
/* AI SEARCH SERVICE                                                         */
/* ========================================================================= */

@Injectable()
export class AiSearchService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly authorizationService: AuthorizationService,

    @Inject(EMBEDDING_PROVIDER)
    private readonly embeddingProvider: EmbeddingProvider,
  ) {}

  /* ========================================================================= */
  /* SEARCH                                                                    */
  /* ========================================================================= */

  async search(
    requestingUserId: string,
    query: string,
    tenantId?: string,
    limit = 10,
  ): Promise<AiSearchResult[]> {
    const normalizedQuery = this.normalizeQuery(query);

    if (!normalizedQuery) {
      return [];
    }

    const safeLimit = Math.min(Math.max(limit, 1), 50);

    const isSuperAdmin =
      await this.authorizationService.isSuperAdmin(requestingUserId);

    const intent = this.detectSearchIntent(normalizedQuery);

    /* ----------------------------------------------------------------------- */
    /* RESOURCE AUTHORIZATION                                                  */
    /* ----------------------------------------------------------------------- */

    if (intent.type === 'RESOURCE_AUTHORIZATION') {
      return this.searchResourceAuthorization(
        requestingUserId,
        intent,
        tenantId,
        isSuperAdmin,
        safeLimit,
      );
    }

    /* ----------------------------------------------------------------------- */
    /* STANDARD AUTHORIZATION                                                  */
    /* ----------------------------------------------------------------------- */

    if (intent.type === 'AUTHORIZATION') {
      if (intent.permission === '__UNRESOLVED__') {
        return [];
      }

      return this.searchAuthorization(
        requestingUserId,
        intent.permission,
        normalizedQuery,
        tenantId,
        isSuperAdmin,
        safeLimit,
      );
    }

    /* ----------------------------------------------------------------------- */
    /* GENERAL SEARCH                                                          */
    /* ----------------------------------------------------------------------- */

    return this.searchGeneral(
      requestingUserId,
      normalizedQuery,
      tenantId,
      isSuperAdmin,
      safeLimit,
    );
  }

  /* ========================================================================= */
  /* RESOURCE AUTHORIZATION SEARCH                                             */
  /* ========================================================================= */

  private async searchResourceAuthorization(
    requestingUserId: string,
    intent: Extract<SearchIntent, { type: 'RESOURCE_AUTHORIZATION' }>,
    tenantId: string | undefined,
    isSuperAdmin: boolean,
    safeLimit: number,
  ): Promise<AiSearchResult[]> {
    /*
     * Example:
     *
     * "Who can edit document abc?"
     *
     * resolves to:
     *
     * permission   = document.update
     * resourceType = DOCUMENT
     * resourceId   = abc
     *
     * IMPORTANT:
     *
     * AI/search metadata is NEVER treated as the authorization source.
     *
     * The live role_resource_permissions table is authoritative.
     */

    /* ----------------------------------------------------------------------- */
    /* TENANT RESOLUTION                                                       */
    /* ----------------------------------------------------------------------- */

    let authorizedTenantIds: string[] = [];

    if (tenantId) {
      /*
       * A normal user must at least be allowed to read the tenant
       * before resource authorization information is exposed.
       */

      if (!isSuperAdmin) {
        const allowed = await this.authorizationService.canAccessTenant(
          requestingUserId,
          tenantId,
          'tenant.read',
        );

        if (!allowed) {
          throw new ForbiddenException(
            'You do not have permission to search this tenant',
          );
        }
      }

      authorizedTenantIds = [tenantId];
    } else if (!isSuperAdmin) {
      /*
       * Without an explicit tenant, only search tenants that the user
       * can actually access.
       */

      authorizedTenantIds = await this.getAuthorizedTenantIds(
        requestingUserId,
        'tenant.read',
      );

      if (authorizedTenantIds.length === 0) {
        return [];
      }
    }

    /* ----------------------------------------------------------------------- */
    /* LIVE AUTHORIZATION CHECK                                                */
    /* ----------------------------------------------------------------------- */

    /*
     * This is the authoritative authorization check.
     *
     * We DO NOT trust:
     *
     *   ai_documents.metadata.resourcePermissions
     *
     * because the AI index can become stale.
     *
     * Instead we check:
     *
     *   role_resource_permissions
     *
     * directly.
     */

    const resourcePermissionWhere: Prisma.RoleResourcePermissionWhereInput = {
      permission: {
        slug: intent.permission,

        isActive: true,

        isDeleted: false,
      },

      resourceType: intent.resourceType,

      resourceId: intent.resourceId,

      isActive: true,

      removedAt: null,

      role: {
        scope: 'TENANT',

        isActive: true,

        isDeleted: false,
      },

      tenant: {
        isActive: true,

        isDeleted: false,

        ...(authorizedTenantIds.length > 0
          ? {
              id: {
                in: authorizedTenantIds,
              },
            }
          : {}),
      },
    };

    const liveResourcePermissions =
      await this.prisma.roleResourcePermission.findMany({
        where: resourcePermissionWhere,

        select: {
          roleId: true,

          tenantId: true,

          permission: {
            select: {
              slug: true,
            },
          },

          role: {
            select: {
              id: true,

              name: true,

              slug: true,
            },
          },
        },
      });

    /*
     * No live grant means there is no authoritative answer.
     *
     * Do not fall back to semantic search.
     */

    if (liveResourcePermissions.length === 0) {
      return [];
    }

    /* ----------------------------------------------------------------------- */
    /* ROLE IDS                                                                 */
    /* ----------------------------------------------------------------------- */

    const roleIds = [
      ...new Set(liveResourcePermissions.map((item) => item.roleId)),
    ];

    /* ----------------------------------------------------------------------- */
    /* AI DOCUMENT SEARCH                                                      */
    /* ----------------------------------------------------------------------- */

    let tenantCondition = Prisma.empty;

    if (authorizedTenantIds.length > 0) {
      tenantCondition = Prisma.sql`
        AND d.tenant_id IN (
          ${Prisma.join(
            authorizedTenantIds.map((id) => Prisma.sql`${id}::uuid`),
            ', ',
          )}
        )
      `;
    }

    try {
      /*
       * We retrieve only the ROLE documents corresponding to roles that
       * currently have the live resource permission.
       *
       * No embedding is required here because the authorization query
       * itself is deterministic.
       */

      const results = await this.prisma.$queryRaw<AiSearchResult[]>(
        Prisma.sql`
          SELECT
            c.id,

            c.document_id AS "documentId",

            c.chunk_index AS "chunkIndex",

            c.content,

            d.source_type AS "sourceType",

            d.source_id AS "sourceId",

            c.metadata AS "chunkMetadata",

            d.metadata AS "documentMetadata",

            d.metadata AS data,

            1.0::float AS "semanticScore",

            1.0::float AS "keywordScore",

            1.0::float AS "hybridScore"

          FROM ai_document_chunks c

          INNER JOIN ai_documents d
            ON d.id = c.document_id

          WHERE
            d.source_type = 'ROLE'

            ${tenantCondition}

            AND d.source_id IN (
              ${Prisma.join(
                roleIds.map((id) => Prisma.sql`${id}::uuid`),
                ', ',
              )}
            )

          ORDER BY
            d.source_id,

            c.chunk_index

          LIMIT ${safeLimit}
        `,
      );

      /*
       * Final defensive filtering.
       *
       * The live database permission remains authoritative.
       *
       * Even if the AI document contains stale metadata, it cannot
       * introduce a role that is not present in liveResourcePermissions.
       */

      const liveRoleIds = new Set(roleIds);

      return results.filter((result) => {
        if (result.sourceType !== 'ROLE') {
          return false;
        }

        if (!liveRoleIds.has(result.sourceId)) {
          return false;
        }

        return liveResourcePermissions.some(
          (resourcePermission) =>
            resourcePermission.roleId === result.sourceId &&
            resourcePermission.permission.slug === intent.permission &&
            resourcePermission.tenantId ===
              this.getDocumentTenantId(result.documentMetadata),
        );
      });
    } catch (error) {
      console.error('AI RESOURCE AUTHORIZATION SEARCH ERROR:', error);

      throw new InternalServerErrorException(
        'AI resource authorization search failed',
      );
    }
  }

  /* ========================================================================= */
  /* STANDARD AUTHORIZATION SEARCH                                             */
  /* ========================================================================= */

  private async searchAuthorization(
    requestingUserId: string,
    permission: string,
    normalizedQuery: string,
    tenantId: string | undefined,
    isSuperAdmin: boolean,
    safeLimit: number,
  ): Promise<AiSearchResult[]> {
    /* ----------------------------------------------------------------------- */
    /* EXPLICIT TENANT                                                         */
    /* ----------------------------------------------------------------------- */

    if (tenantId && !isSuperAdmin) {
      const allowed = await this.authorizationService.canAccessTenant(
        requestingUserId,
        tenantId,
        permission,
      );

      if (!allowed) {
        throw new ForbiddenException(
          'You do not have permission to search this tenant',
        );
      }
    }

    /* ----------------------------------------------------------------------- */
    /* GLOBAL SEARCH                                                            */
    /* ----------------------------------------------------------------------- */

    let authorizedTenantIds: string[] | null = null;

    if (!isSuperAdmin && !tenantId) {
      authorizedTenantIds = await this.getAuthorizedTenantIds(
        requestingUserId,
        permission,
      );

      if (authorizedTenantIds.length === 0) {
        return [];
      }
    }

    return this.executeSearch({
      normalizedQuery,

      tenantId,

      authorizedTenantIds,

      authorizationPermission: permission,

      safeLimit,
    });
  }

  /* ========================================================================= */
  /* GENERAL SEARCH                                                            */
  /* ========================================================================= */

  private async searchGeneral(
    requestingUserId: string,
    normalizedQuery: string,
    tenantId: string | undefined,
    isSuperAdmin: boolean,
    safeLimit: number,
  ): Promise<AiSearchResult[]> {
    /* ----------------------------------------------------------------------- */
    /* SUPER ADMIN                                                             */
    /* ----------------------------------------------------------------------- */

    if (isSuperAdmin) {
      return this.executeSearch({
        normalizedQuery,

        tenantId,

        authorizedTenantIds: null,

        authorizationPermission: null,

        safeLimit,
      });
    }

    /* ----------------------------------------------------------------------- */
    /* EXPLICIT TENANT                                                         */
    /* ----------------------------------------------------------------------- */

    if (tenantId) {
      const allowed = await this.authorizationService.canAccessTenant(
        requestingUserId,
        tenantId,
        'tenant.read',
      );

      if (!allowed) {
        throw new ForbiddenException(
          'You do not have permission to search this tenant',
        );
      }

      return this.executeSearch({
        normalizedQuery,

        tenantId,

        authorizedTenantIds: null,

        authorizationPermission: null,

        safeLimit,
      });
    }

    /* ----------------------------------------------------------------------- */
    /* GLOBAL USER SEARCH                                                       */
    /* ----------------------------------------------------------------------- */

    const authorizedTenantIds = await this.getAuthorizedTenantIds(
      requestingUserId,
      'tenant.read',
    );

    if (authorizedTenantIds.length === 0) {
      return [];
    }

    return this.executeSearch({
      normalizedQuery,

      tenantId: undefined,

      authorizedTenantIds,

      authorizationPermission: null,

      safeLimit,
    });
  }

  /* ========================================================================= */
  /* EXECUTE SEARCH                                                            */
  /* ========================================================================= */

  private async executeSearch({
    normalizedQuery,
    tenantId,
    authorizedTenantIds,
    authorizationPermission,
    safeLimit,
  }: {
    normalizedQuery: string;
    tenantId?: string;
    authorizedTenantIds: string[] | null;
    authorizationPermission: string | null;
    safeLimit: number;
  }): Promise<AiSearchResult[]> {
    /* ----------------------------------------------------------------------- */
    /* EMBEDDING                                                               */
    /* ----------------------------------------------------------------------- */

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

    /* ----------------------------------------------------------------------- */
    /* TENANT FILTER                                                           */
    /* ----------------------------------------------------------------------- */

    let tenantCondition = Prisma.empty;

    if (tenantId) {
      tenantCondition = Prisma.sql`
        AND d.tenant_id = ${tenantId}::uuid
      `;
    } else if (authorizedTenantIds?.length) {
      tenantCondition = Prisma.sql`
        AND d.tenant_id IN (
          ${Prisma.join(
            authorizedTenantIds.map((id) => Prisma.sql`${id}::uuid`),
            ', ',
          )}
        )
      `;
    }

    /* ----------------------------------------------------------------------- */
    /* AUTHORIZATION FILTER                                                    */
    /* ----------------------------------------------------------------------- */

    let authorizationCondition = Prisma.empty;

    if (authorizationPermission) {
      authorizationCondition = Prisma.sql`
        AND d.source_type = 'ROLE'

        AND d.metadata->'permissions'
            ? ${authorizationPermission}
      `;
    }

    const candidateLimit = Math.min(Math.max(safeLimit * 5, 20), 100);

    /* ----------------------------------------------------------------------- */
    /* DATABASE SEARCH                                                         */
    /* ----------------------------------------------------------------------- */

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

      /* --------------------------------------------------------------------- */
      /* DEFENSIVE AUTHORIZATION CHECK                                        */
      /* --------------------------------------------------------------------- */

      if (authorizationPermission) {
        return results.filter((result) => {
          if (result.sourceType !== 'ROLE') {
            return false;
          }

          const metadata = this.getRoleMetadata(result.documentMetadata);

          return metadata.permissions.includes(authorizationPermission);
        });
      }

      return results;
    } catch (error) {
      console.error('AI SEARCH ERROR:', error);

      throw new InternalServerErrorException('AI search failed');
    }
  }

  /* ========================================================================= */
  /* SEARCH INTENT                                                             */
  /* ========================================================================= */

  private detectSearchIntent(query: string): SearchIntent {
    const normalized = this.normalizeQuery(query);

    if (!this.isAuthorizationQuestion(normalized)) {
      return {
        type: 'GENERAL',
      };
    }

    /* ----------------------------------------------------------------------- */
    /* RESOURCE AUTHORIZATION FIRST                                            */
    /* ----------------------------------------------------------------------- */

    const resourceAuthorization = this.resolveResourceAuthorization(normalized);

    if (resourceAuthorization) {
      return {
        type: 'RESOURCE_AUTHORIZATION',

        ...resourceAuthorization,
      };
    }

    /* ----------------------------------------------------------------------- */
    /* STANDARD AUTHORIZATION                                                  */
    /* ----------------------------------------------------------------------- */

    const permission = this.resolvePermission(normalized);

    if (!permission) {
      return {
        type: 'AUTHORIZATION',

        permission: '__UNRESOLVED__',
      };
    }

    return {
      type: 'AUTHORIZATION',

      permission,
    };
  }

  /* ========================================================================= */
  /* AUTHORIZATION QUESTION DETECTION                                          */
  /* ========================================================================= */

  private isAuthorizationQuestion(query: string): boolean {
    return (
      /\bwho\s+(can|may|is\s+allowed\s+to|has\s+permission\s+to)\b/.test(
        query,
      ) ||
      /\bwhich\s+(role|roles|user|users)\s+(can|may)\b/.test(query) ||
      /\bwhat\s+(role|roles)\s+(can|may)\b/.test(query) ||
      /\bwho\s+is\s+allowed\b/.test(query) ||
      /\bwho\s+has\s+permission\b/.test(query)
    );
  }

  /* ========================================================================= */
  /* RESOURCE AUTHORIZATION RESOLUTION                                         */
  /* ========================================================================= */

  private resolveResourceAuthorization(query: string): {
    permission: string;
    resourceType: string;
    resourceId: string;
  } | null {
    const resourceType = this.resolveResourceType(query);

    if (!resourceType) {
      return null;
    }

    const resourceId = this.extractResourceId(query, resourceType);

    if (!resourceId) {
      return null;
    }

    const action = this.resolveAction(query);

    if (!action) {
      return null;
    }

    return {
      permission: `${this.normalizeResourceName(resourceType)}.${action}`,

      resourceType,

      resourceId,
    };
  }

  /* ========================================================================= */
  /* RESOURCE TYPE                                                             */
  /* ========================================================================= */

  private resolveResourceType(query: string): string | null {
    if (this.containsAny(query, ['document', 'documents'])) {
      return 'DOCUMENT';
    }

    if (this.containsAny(query, ['file', 'files'])) {
      return 'FILE';
    }

    if (this.containsAny(query, ['project', 'projects'])) {
      return 'PROJECT';
    }

    if (this.containsAny(query, ['resource', 'resources'])) {
      return 'RESOURCE';
    }

    return null;
  }

  /* ========================================================================= */
  /* RESOURCE NAME                                                             */
  /* ========================================================================= */

  private normalizeResourceName(resourceType: string): string {
    return resourceType.toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  /* ========================================================================= */
  /* RESOURCE ID EXTRACTION                                                    */
  /* ========================================================================= */

  private extractResourceId(
    query: string,
    resourceType: string,
  ): string | null {
    /*
     * We intentionally support explicit identifiers.
     *
     * Examples:
     *
     *   document abc123
     *   document: abc123
     *   document id abc123
     *   document #abc123
     */

    const resourceWord = resourceType.toLowerCase();

    const patterns = [
      new RegExp(
        `\\b${resourceWord}\\s+id\\s*[:#]?\\s*([a-zA-Z0-9_-]{2,})\\b`,
        'i',
      ),

      new RegExp(
        `\\b${resourceWord}\\s+identifier\\s*[:#]?\\s*([a-zA-Z0-9_-]{2,})\\b`,
        'i',
      ),

      new RegExp(`\\b${resourceWord}\\s*[:#]\\s*([a-zA-Z0-9_-]{2,})\\b`, 'i'),

      new RegExp(`\\b${resourceWord}\\s+([a-zA-Z0-9_-]{2,})\\b`, 'i'),
    ];

    const ignoredWords = new Set([
      'can',
      'may',
      'the',
      'who',
      'which',
      'what',
      'this',
      'that',
      'please',
      'edit',
      'update',
      'delete',
      'remove',
      'read',
      'view',
      'see',
      'show',
      'access',
      'inspect',
    ]);

    for (const pattern of patterns) {
      const match = query.match(pattern);

      if (!match?.[1]) {
        continue;
      }

      const value = match[1].trim();

      if (ignoredWords.has(value.toLowerCase())) {
        continue;
      }

      return value;
    }

    return null;
  }

  /* ========================================================================= */
  /* PERMISSION RESOLUTION                                                     */
  /* ========================================================================= */

  private resolvePermission(query: string): string | null {
    const resource = this.resolveResource(query);

    if (!resource) {
      return null;
    }

    const action = this.resolveAction(query);

    if (!action) {
      return null;
    }

    return `${resource}.${action}`;
  }

  /* ========================================================================= */
  /* RESOURCE RESOLUTION                                                       */
  /* ========================================================================= */

  private resolveResource(query: string): string | null {
    /*
     * CHILD RESOURCES FIRST.
     */

    if (
      this.containsAny(query, [
        'tenant member',
        'tenant members',
        'member to tenant',
        'members to tenant',
        'member in tenant',
        'members in tenant',
        'member from tenant',
        'members from tenant',
        'member of tenant',
        'members of tenant',
      ])
    ) {
      return 'tenant.member';
    }

    if (this.containsAny(query, ['permission', 'permissions'])) {
      return 'permission';
    }

    if (this.containsAny(query, ['role', 'roles'])) {
      return 'role';
    }

    if (this.containsAny(query, ['user', 'users', 'account', 'accounts'])) {
      return 'user';
    }

    if (
      this.containsAny(query, [
        'tenant',
        'tenants',
        'organization',
        'organizations',
      ])
    ) {
      return 'tenant';
    }

    return null;
  }

  /* ========================================================================= */
  /* ACTION RESOLUTION                                                         */
  /* ========================================================================= */

  private resolveAction(query: string): string | null {
    if (
      this.containsAny(query, [
        'delete',
        'remove',
        'deactivate',
        'disable',
        'revoke',
      ])
    ) {
      return 'remove';
    }

    if (this.containsAny(query, ['update', 'edit', 'modify', 'change'])) {
      return 'update';
    }

    if (
      this.containsAny(query, [
        'read',
        'view',
        'see',
        'list',
        'show',
        'access',
        'inspect',
      ])
    ) {
      return 'read';
    }

    if (this.containsAny(query, ['add', 'create', 'invite', 'register'])) {
      return 'add';
    }

    return null;
  }

  /* ========================================================================= */
  /* AUTHORIZED TENANTS                                                        */
  /* ========================================================================= */

  private async getAuthorizedTenantIds(
    requestingUserId: string,
    permissionSlug: string,
  ): Promise<string[]> {
    const memberships = await this.prisma.tenantMember.findMany({
      where: {
        userId: requestingUserId,

        isActive: true,

        removedAt: null,

        tenant: {
          isActive: true,

          isDeleted: false,
        },

        roles: {
          some: {
            isActive: true,

            removedAt: null,

            role: {
              scope: 'TENANT',

              isActive: true,

              isDeleted: false,

              permissions: {
                some: {
                  isActive: true,

                  removedAt: null,

                  permission: {
                    slug: permissionSlug,

                    isActive: true,

                    isDeleted: false,
                  },
                },
              },
            },
          },
        },
      },

      select: {
        tenantId: true,
      },
    });

    return [...new Set(memberships.map((membership) => membership.tenantId))];
  }

  /* ========================================================================= */
  /* ROLE METADATA                                                             */
  /* ========================================================================= */

  private getRoleMetadata(metadata: unknown): {
    permissions: string[];

    resourcePermissions: Array<{
      permission: string;
      resourceType: string;
      resourceId: string;
      metadata: unknown;
    }>;
  } {
    if (!metadata || typeof metadata !== 'object') {
      return {
        permissions: [],

        resourcePermissions: [],
      };
    }

    const value = metadata as {
      permissions?: unknown;

      resourcePermissions?: unknown;
    };

    const permissions = Array.isArray(value.permissions)
      ? value.permissions.filter(
          (permission): permission is string => typeof permission === 'string',
        )
      : [];

    const resourcePermissions = Array.isArray(value.resourcePermissions)
      ? value.resourcePermissions
          .filter(
            (
              permission,
            ): permission is {
              permission: string;
              resourceType: string;
              resourceId: string;
              metadata?: unknown;
            } =>
              !!permission &&
              typeof permission === 'object' &&
              typeof (
                permission as {
                  permission?: unknown;
                }
              ).permission === 'string' &&
              typeof (
                permission as {
                  resourceType?: unknown;
                }
              ).resourceType === 'string' &&
              typeof (
                permission as {
                  resourceId?: unknown;
                }
              ).resourceId === 'string',
          )
          .map((permission) => ({
            permission: permission.permission,

            resourceType: permission.resourceType,

            resourceId: permission.resourceId,

            metadata: permission.metadata ?? null,
          }))
      : [];

    return {
      permissions,

      resourcePermissions,
    };
  }

  /* ========================================================================= */
  /* DOCUMENT TENANT ID                                                        */
  /* ========================================================================= */

  private getDocumentTenantId(metadata: unknown): string | null {
    if (!metadata || typeof metadata !== 'object') {
      return null;
    }

    const value = metadata as {
      tenantId?: unknown;
    };

    return typeof value.tenantId === 'string' ? value.tenantId : null;
  }

  /* ========================================================================= */
  /* STRING HELPERS                                                            */
  /* ========================================================================= */

  private containsAny(query: string, values: string[]): boolean {
    return values.some((value) => query.includes(value));
  }

  /* ========================================================================= */
  /* NORMALIZE QUERY                                                           */
  /* ========================================================================= */

  private normalizeQuery(query: string): string {
    return query
      .toLowerCase()
      .replace(/[?!.,;:'"`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
}
