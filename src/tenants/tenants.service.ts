import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { AuditAction, AuditResource, Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { TenantQueryDto } from './dto/tenant-query.dto';
import { AiIndexingService } from '../ai/indexing/ai-indexing.service';

@Injectable()
export class TenantsService {
  private readonly logger = new Logger(TenantsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly aiIndexingService: AiIndexingService,
  ) {}

  // ==========================================================================
  // AUDIT HELPER
  // ==========================================================================

  /**
   * Audit logging must never break the primary business operation.
   *
   * Example:
   * - Tenant is successfully created
   * - Audit insert fails
   * - Tenant creation still succeeds
   * - Failure is logged for operational monitoring
   */
  private async recordAuditSafe(params: {
    actorId?: string | null;
    tenantId?: string | null;
    action: AuditAction;
    resource: AuditResource;
    resourceId?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.auditService.record(params);
    } catch (error) {
      this.logger.error(
        `Failed to create audit log for ${params.action}:${params.resource}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // ==========================================================================
  // CREATE TENANT
  // ==========================================================================

  async create(userId: string, dto: CreateTenantDto) {
    console.log('[TENANTS] Creating tenant for user:', userId);

    const slug = dto.slug.trim().toLowerCase();

    const existingTenant = await this.prisma.tenant.findUnique({
      where: {
        slug,
      },
    });

    if (existingTenant) {
      throw new ConflictException('A tenant with this slug already exists');
    }

    const tenant = await this.prisma.tenant.create({
      data: {
        name: dto.name.trim(),
        slug,

        description: dto.description?.trim() || null,
        legalName: dto.legalName?.trim() || null,

        contactEmail: dto.contactEmail?.trim().toLowerCase() || null,

        contactPhone: dto.contactPhone?.trim() || null,

        websiteUrl: dto.websiteUrl?.trim() || null,

        country: dto.country?.trim() || null,

        state: dto.state?.trim() || null,

        city: dto.city?.trim() || null,

        timezone: dto.timezone?.trim() || null,

        members: {
          create: {
            userId,
            isActive: true,
          },
        },
      },
    });

    await this.recordAuditSafe({
      actorId: userId,
      tenantId: tenant.id,
      action: AuditAction.CREATE,
      resource: AuditResource.TENANT,
      resourceId: tenant.id,
      metadata: {
        name: tenant.name,
        slug: tenant.slug,
      },
    });

    // ----------------------------------------------------------
    // AI INDEXING
    // ----------------------------------------------------------
    // Do not make tenant creation fail if AI indexing fails.
    void this.aiIndexingService.indexTenant(tenant.id).catch((error) => {
      this.logger.error(
        `Failed to index tenant ${tenant.id} after creation`,
        error instanceof Error ? error.stack : String(error),
      );
    });

    return {
      message: 'Tenant created successfully',
      tenant,
    };
  }

  // ==========================================================================
  // GET MY TENANTS
  // ==========================================================================

  async findAllForUser(userId: string, query: TenantQueryDto) {
    const page = Math.max(query.page ?? 1, 1);
    const limit = Math.min(Math.max(query.limit ?? 10, 1), 100);

    const search = query.search?.trim();

    const skip = (page - 1) * limit;

    const where = {
      isDeleted: false,

      members: {
        some: {
          userId,
          isActive: true,
        },
      },

      ...(search
        ? {
            OR: [
              {
                name: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                slug: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                contactEmail: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
            ],
          }
        : {}),
    };

    const [tenants, total] = await Promise.all([
      this.prisma.tenant.findMany({
        where,
        skip,
        take: limit,

        orderBy: {
          createdAt: 'desc',
        },
      }),

      this.prisma.tenant.count({
        where,
      }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      tenants,

      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    };
  }

  // ==========================================================================
  // GET ONE TENANT
  // ==========================================================================

  async findOneForUser(userId: string, tenantId: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: {
        id: tenantId,

        isDeleted: false,

        members: {
          some: {
            userId,
            isActive: true,
          },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    return tenant;
  }

  // ==========================================================================
  // UPDATE TENANT
  // ==========================================================================

  async update(userId: string, tenantId: string, dto: UpdateTenantDto) {
    // ------------------------------------------------------------------------
    // Verify membership
    // ------------------------------------------------------------------------

    const tenant = await this.prisma.tenant.findFirst({
      where: {
        id: tenantId,

        isDeleted: false,

        members: {
          some: {
            userId,
            isActive: true,
          },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    // ------------------------------------------------------------------------
    // Build update payload
    // ------------------------------------------------------------------------

    const data: {
      name?: string;
      slug?: string;
      description?: string | null;
      legalName?: string | null;
      contactEmail?: string | null;
      contactPhone?: string | null;
      websiteUrl?: string | null;
      country?: string | null;
      state?: string | null;
      city?: string | null;
      timezone?: string | null;
      isActive?: boolean;
    } = {};

    // ------------------------------------------------------------------------
    // Name
    // ------------------------------------------------------------------------

    if (dto.name !== undefined) {
      const name = dto.name.trim();

      if (!name) {
        throw new ConflictException('Tenant name cannot be empty');
      }

      data.name = name;
    }

    // ------------------------------------------------------------------------
    // Slug
    // ------------------------------------------------------------------------

    if (dto.slug !== undefined) {
      const slug = dto.slug.trim().toLowerCase();

      if (!slug) {
        throw new ConflictException('Tenant slug cannot be empty');
      }

      if (slug !== tenant.slug) {
        const existingTenant = await this.prisma.tenant.findUnique({
          where: {
            slug,
          },
        });

        if (existingTenant && existingTenant.id !== tenantId) {
          throw new ConflictException('A tenant with this slug already exists');
        }
      }

      data.slug = slug;
    }

    // ------------------------------------------------------------------------
    // Description
    // ------------------------------------------------------------------------

    if (dto.description !== undefined) {
      data.description = dto.description.trim() || null;
    }

    // ------------------------------------------------------------------------
    // Legal name
    // ------------------------------------------------------------------------

    if (dto.legalName !== undefined) {
      data.legalName = dto.legalName.trim() || null;
    }

    // ------------------------------------------------------------------------
    // Contact email
    // ------------------------------------------------------------------------

    if (dto.contactEmail !== undefined) {
      data.contactEmail = dto.contactEmail.trim().toLowerCase() || null;
    }

    // ------------------------------------------------------------------------
    // Contact phone
    // ------------------------------------------------------------------------

    if (dto.contactPhone !== undefined) {
      data.contactPhone = dto.contactPhone.trim() || null;
    }

    // ------------------------------------------------------------------------
    // Website
    // ------------------------------------------------------------------------

    if (dto.websiteUrl !== undefined) {
      data.websiteUrl = dto.websiteUrl.trim() || null;
    }

    // ------------------------------------------------------------------------
    // Location
    // ------------------------------------------------------------------------

    if (dto.country !== undefined) {
      data.country = dto.country.trim() || null;
    }

    if (dto.state !== undefined) {
      data.state = dto.state.trim() || null;
    }

    if (dto.city !== undefined) {
      data.city = dto.city.trim() || null;
    }

    // ------------------------------------------------------------------------
    // Timezone
    // ------------------------------------------------------------------------

    if (dto.timezone !== undefined) {
      data.timezone = dto.timezone.trim() || null;
    }

    // ------------------------------------------------------------------------
    // Active state
    // ------------------------------------------------------------------------

    if (dto.isActive !== undefined) {
      data.isActive = dto.isActive;
    }

    // ------------------------------------------------------------------------
    // Nothing to update
    // ------------------------------------------------------------------------

    if (Object.keys(data).length === 0) {
      throw new BadRequestException(
        'No tenant fields were provided for update',
      );
    }

    // ------------------------------------------------------------------------
    // Update
    // ------------------------------------------------------------------------

    const updatedTenant = await this.prisma.tenant.update({
      where: {
        id: tenantId,
      },

      data,
    });

    // ------------------------------------------------------------------------
    // AUDIT
    // ------------------------------------------------------------------------

    await this.recordAuditSafe({
      actorId: userId,
      tenantId,
      action: AuditAction.UPDATE,
      resource: AuditResource.TENANT,
      resourceId: tenantId,
      metadata: {
        changes: data,
      },
    });

    // ----------------------------------------------------------
    // AI INDEXING
    // ----------------------------------------------------------

    // Rebuild the tenant AI document because tenant information
    // may have changed.
    void this.aiIndexingService.indexTenant(tenantId).catch((error) => {
      this.logger.error(
        `Failed to re-index tenant ${tenantId} after update`,
        error instanceof Error ? error.stack : String(error),
      );
    });

    return updatedTenant;

    return updatedTenant;
  }

  // ==========================================================================
  // ADD MEMBER
  // ==========================================================================

  async addMember(userId: string, tenantId: string, targetUserId: string) {
    const tenant = await this.findOneForUser(userId, tenantId);

    const targetUser = await this.prisma.user.findUnique({
      where: {
        id: targetUserId,
      },
    });

    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    const existingMember = await this.prisma.tenantMember.findUnique({
      where: {
        tenantId_userId: {
          tenantId,
          userId: targetUserId,
        },
      },
    });

    // ------------------------------------------------------------------------
    // Existing active member
    // ------------------------------------------------------------------------

    if (existingMember?.isActive) {
      throw new ConflictException('User is already a member of this tenant');
    }

    // ------------------------------------------------------------------------
    // Restore previously removed member
    // ------------------------------------------------------------------------

    if (existingMember) {
      const member = await this.prisma.tenantMember.update({
        where: {
          id: existingMember.id,
        },

        data: {
          isActive: true,
          removedAt: null,
        },

        include: {
          user: {
            select: {
              id: true,
              email: true,
              status: true,
              isVerified: true,
              isEmailVerified: true,
              createdAt: true,
            },
          },
        },
      });

      // ----------------------------------------------------------------------
      // AUDIT RESTORATION
      // ----------------------------------------------------------------------

      await this.recordAuditSafe({
        actorId: userId,
        tenantId: tenant.id,
        action: AuditAction.RESTORE,
        resource: AuditResource.TENANT_MEMBER,
        resourceId: member.id,
        metadata: {
          targetUserId,
          targetUserEmail: targetUser.email,
        },
      });

      return {
        message: 'Tenant member restored successfully',
        member,
      };
    }

    // ------------------------------------------------------------------------
    // Create new membership
    // ------------------------------------------------------------------------

    const member = await this.prisma.tenantMember.create({
      data: {
        tenantId: tenant.id,
        userId: targetUserId,
        isActive: true,
      },

      include: {
        user: {
          select: {
            id: true,
            email: true,
            status: true,
            isVerified: true,
            isEmailVerified: true,
            createdAt: true,
          },
        },
      },
    });

    // ------------------------------------------------------------------------
    // AUDIT MEMBER CREATION
    // ------------------------------------------------------------------------

    await this.recordAuditSafe({
      actorId: userId,
      tenantId: tenant.id,
      action: AuditAction.CREATE,
      resource: AuditResource.TENANT_MEMBER,
      resourceId: member.id,
      metadata: {
        targetUserId,
        targetUserEmail: targetUser.email,
      },
    });

    return {
      message: 'Tenant member added successfully',
      member,
    };
  }

  // ==========================================================================
  // GET TENANT MEMBERS
  // ==========================================================================

  async findMembers(userId: string, tenantId: string, query: TenantQueryDto) {
    await this.findOneForUser(userId, tenantId);

    const page = Math.max(query.page ?? 1, 1);

    const limit = Math.min(Math.max(query.limit ?? 10, 1), 100);

    const search = query.search?.trim();

    const skip = (page - 1) * limit;

    const where = {
      tenantId,
      isActive: true,

      ...(search
        ? {
            user: {
              email: {
                contains: search,
                mode: 'insensitive' as const,
              },
            },
          }
        : {}),
    };

    const [members, total] = await Promise.all([
      this.prisma.tenantMember.findMany({
        where,
        skip,
        take: limit,

        include: {
          user: {
            select: {
              id: true,
              email: true,
              status: true,
              isVerified: true,
              isEmailVerified: true,
              createdAt: true,
            },
          },
        },

        orderBy: {
          joinedAt: 'desc',
        },
      }),

      this.prisma.tenantMember.count({
        where,
      }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      members,

      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    };
  }

  // ==========================================================================
  // REMOVE MEMBER
  // ==========================================================================

  async removeMember(userId: string, tenantId: string, targetUserId: string) {
    await this.findOneForUser(userId, tenantId);

    const member = await this.prisma.tenantMember.findUnique({
      where: {
        tenantId_userId: {
          tenantId,
          userId: targetUserId,
        },
      },

      include: {
        user: {
          select: {
            id: true,
            email: true,
          },
        },
      },
    });

    if (!member || !member.isActive) {
      throw new NotFoundException('Tenant member not found');
    }

    // ------------------------------------------------------------------------
    // Soft remove
    // ------------------------------------------------------------------------

    await this.prisma.tenantMember.update({
      where: {
        id: member.id,
      },

      data: {
        isActive: false,
        removedAt: new Date(),
      },
    });

    // ------------------------------------------------------------------------
    // AUDIT MEMBER REMOVAL
    // ------------------------------------------------------------------------

    await this.recordAuditSafe({
      actorId: userId,
      tenantId,
      action: AuditAction.DELETE,
      resource: AuditResource.TENANT_MEMBER,
      resourceId: member.id,
      metadata: {
        targetUserId,
        targetUserEmail: member.user.email,
      },
    });

    return {
      message: 'Tenant member removed successfully',
    };
  }
}
