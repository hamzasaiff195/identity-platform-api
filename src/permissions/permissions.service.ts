import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { AuditAction, AuditResource } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AiIndexingService } from '../ai/indexing/ai-indexing.service';

@Injectable()
export class PermissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly aiIndexingService: AiIndexingService,
  ) {}

  // ==========================================================================
  // CREATE PERMISSION
  // ==========================================================================

  async create(
    actorId: string,
    data: {
      name: string;
      slug: string;
      description?: string | null;
    },
  ) {
    const name = data.name.trim();
    const slug = data.slug.trim().toLowerCase();

    const existing = await this.prisma.permission.findUnique({
      where: {
        slug,
      },
    });

    if (existing) {
      throw new ConflictException(
        `Permission with slug "${slug}" already exists`,
      );
    }

    const permission = await this.prisma.permission.create({
      data: {
        name,
        slug,
        description: data.description?.trim() || null,
      },
    });

    // ------------------------------------------------------------------------
    // AUDIT
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId,
      action: AuditAction.CREATE,
      resource: AuditResource.PERMISSION,
      resourceId: permission.id,

      metadata: {
        permissionId: permission.id,
        name: permission.name,
        slug: permission.slug,
        description: permission.description,
      },
    });

    return permission;
  }

  // ==========================================================================
  // GET ALL PERMISSIONS
  // ==========================================================================

  async findAll() {
    return this.prisma.permission.findMany({
      where: {
        isDeleted: false,
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // ==========================================================================
  // GET ONE PERMISSION
  // ==========================================================================

  async findOne(id: string) {
    const permission = await this.prisma.permission.findFirst({
      where: {
        id,
        isDeleted: false,
      },
    });

    if (!permission) {
      throw new NotFoundException('Permission not found');
    }

    return permission;
  }

  // ==========================================================================
  // UPDATE PERMISSION
  // ==========================================================================

  async update(
    actorId: string,
    id: string,
    data: {
      name?: string;
      slug?: string;
      description?: string | null;
    },
  ) {
    // ------------------------------------------------------------------------
    // Get current permission so we can:
    // - verify it exists
    // - capture previous values for the audit log
    // ------------------------------------------------------------------------

    const existingPermission = await this.findOne(id);

    let slug: string | undefined;

    // ------------------------------------------------------------------------
    // Validate slug
    // ------------------------------------------------------------------------

    if (data.slug !== undefined) {
      slug = data.slug.trim().toLowerCase();

      if (!slug) {
        throw new ConflictException('Permission slug cannot be empty');
      }

      const existing = await this.prisma.permission.findFirst({
        where: {
          slug,

          NOT: {
            id,
          },
        },
      });

      if (existing) {
        throw new ConflictException(
          `Permission with slug "${slug}" already exists`,
        );
      }
    }

    // ------------------------------------------------------------------------
    // Validate name
    // ------------------------------------------------------------------------

    let name: string | undefined;

    if (data.name !== undefined) {
      name = data.name.trim();

      if (!name) {
        throw new ConflictException('Permission name cannot be empty');
      }
    }

    // ------------------------------------------------------------------------
    // Build update data
    // ------------------------------------------------------------------------

    const updateData = {
      ...(name !== undefined && {
        name,
      }),

      ...(slug !== undefined && {
        slug,
      }),

      ...(data.description !== undefined && {
        description: data.description?.trim() || null,
      }),
    };

    // ------------------------------------------------------------------------
    // Nothing to update
    // ------------------------------------------------------------------------

    if (Object.keys(updateData).length === 0) {
      throw new ConflictException(
        'No permission fields were provided for update',
      );
    }

    // ------------------------------------------------------------------------
    // Update
    // ------------------------------------------------------------------------

    const permission = await this.prisma.permission.update({
      where: {
        id,
      },

      data: updateData,
    });

    // ------------------------------------------------------------------------
    // AUDIT
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId,
      action: AuditAction.UPDATE,
      resource: AuditResource.PERMISSION,
      resourceId: permission.id,

      metadata: {
        permissionId: permission.id,

        changes: {
          ...(name !== undefined &&
            name !== existingPermission.name && {
              name: {
                from: existingPermission.name,
                to: name,
              },
            }),

          ...(slug !== undefined &&
            slug !== existingPermission.slug && {
              slug: {
                from: existingPermission.slug,
                to: slug,
              },
            }),

          ...(data.description !== undefined &&
            data.description?.trim() !== existingPermission.description && {
              description: {
                from: existingPermission.description,
                to: data.description?.trim() || null,
              },
            }),
        },
      },
    });

    return permission;
  }

  // ==========================================================================
  // SOFT DELETE PERMISSION
  // ==========================================================================

  async remove(actorId: string, id: string) {
    // ------------------------------------------------------------------------
    // Verify permission exists and capture its current state.
    // ------------------------------------------------------------------------

    const permission = await this.findOne(id);

    const deletedAt = new Date();

    // ------------------------------------------------------------------------
    // Soft delete
    // ------------------------------------------------------------------------

    const deletedPermission = await this.prisma.permission.update({
      where: {
        id,
      },

      data: {
        isDeleted: true,
        isActive: false,
        deletedAt,
      },
    });

    // ------------------------------------------------------------------------
    // AUDIT
    // ------------------------------------------------------------------------

    await this.auditService.record({
      actorId,
      action: AuditAction.DELETE,
      resource: AuditResource.PERMISSION,
      resourceId: permission.id,

      metadata: {
        permissionId: permission.id,
        name: permission.name,
        slug: permission.slug,

        previousIsActive: permission.isActive,
        previousIsDeleted: permission.isDeleted,

        deletedAt: deletedAt.toISOString(),
      },
    });

    return deletedPermission;
  }

  private async reindexAffectedTenants(permissionId: string) {
    const rolePermissions = await this.prisma.rolePermission.findMany({
      where: {
        permissionId,
        isActive: true,
        removedAt: null,
        role: {
          scope: 'TENANT',
          tenantId: {
            not: null,
          },
          isActive: true,
          isDeleted: false,
        },
      },
      select: {
        role: {
          select: {
            tenantId: true,
          },
        },
      },
    });

    const tenantIds = [
      ...new Set(
        rolePermissions
          .map((rp) => rp.role.tenantId)
          .filter((tenantId): tenantId is string => Boolean(tenantId)),
      ),
    ];

    for (const tenantId of tenantIds) {
      void this.aiIndexingService.indexTenant(tenantId).catch((error) => {
        console.error(
          `Failed to re-index tenant ${tenantId} after permission ${permissionId} change`,
          error,
        );
      });
    }
  }
}
