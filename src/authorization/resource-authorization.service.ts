import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

import { GrantResourcePermissionDto } from './dto/grant-resource-permission.dto';

@Injectable()
export class ResourceAuthorizationService {
  constructor(private readonly prisma: PrismaService) {}

  // ==========================================================================
  // CHECK RESOURCE PERMISSION
  // ==========================================================================

  async hasResourcePermission(
    userId: string,
    tenantId: string,
    resourceType: string,
    resourceId: string,
    permissionSlug: string,
  ): Promise<boolean> {
    const normalizedResourceType = resourceType.trim().toUpperCase();
    const normalizedResourceId = resourceId.trim();

    if (!normalizedResourceType || !normalizedResourceId) {
      return false;
    }

    // ------------------------------------------------------------------------
    // SUPER ADMIN
    // ------------------------------------------------------------------------

    const superAdmin = await this.prisma.systemRoleUser.findFirst({
      where: {
        userId,

        isActive: true,
        removedAt: null,

        role: {
          scope: 'SYSTEM',
          slug: 'super-admin',

          isActive: true,
          isDeleted: false,

          tenantId: null,
        },
      },

      select: {
        id: true,
      },
    });

    if (superAdmin) {
      return true;
    }

    // ------------------------------------------------------------------------
    // TENANT MEMBERSHIP
    // ------------------------------------------------------------------------

    const membership = await this.prisma.tenantMember.findFirst({
      where: {
        userId,
        tenantId,

        isActive: true,
        removedAt: null,

        tenant: {
          isActive: true,
          isDeleted: false,
        },
      },

      select: {
        id: true,
      },
    });

    if (!membership) {
      return false;
    }

    // ------------------------------------------------------------------------
    // ROLE → RESOURCE → PERMISSION
    // ------------------------------------------------------------------------

    const assignment = await this.prisma.roleResourcePermission.findFirst({
      where: {
        tenantId,

        resourceType: normalizedResourceType,
        resourceId: normalizedResourceId,

        isActive: true,
        removedAt: null,

        permission: {
          slug: permissionSlug,
          isActive: true,
          isDeleted: false,
        },

        role: {
          scope: 'TENANT',
          tenantId,

          isActive: true,
          isDeleted: false,

          tenantMembers: {
            some: {
              tenantMemberId: membership.id,

              isActive: true,
              removedAt: null,
            },
          },
        },
      },

      select: {
        id: true,
      },
    });

    return !!assignment;
  }

  // ==========================================================================
  // ASSERT
  // ==========================================================================

  async assertResourcePermission(
    userId: string,
    tenantId: string,
    resourceType: string,
    resourceId: string,
    permissionSlug: string,
  ): Promise<void> {
    const allowed = await this.hasResourcePermission(
      userId,
      tenantId,
      resourceType,
      resourceId,
      permissionSlug,
    );

    if (!allowed) {
      throw new ForbiddenException(
        `Missing resource permission: ${permissionSlug}`,
      );
    }
  }

  // ==========================================================================
  // GRANT
  // ==========================================================================

  async grantPermission(
    requestingUserId: string,
    tenantId: string,
    dto: GrantResourcePermissionDto,
  ) {
    const resourceType = dto.resourceType.trim().toUpperCase();
    const resourceId = dto.resourceId.trim();

    if (!resourceType || !resourceId) {
      throw new BadRequestException('resourceType and resourceId are required');
    }

    // ------------------------------------------------------------------------
    // Requesting user must be tenant member.
    // ------------------------------------------------------------------------

    const membership = await this.prisma.tenantMember.findFirst({
      where: {
        userId: requestingUserId,
        tenantId,

        isActive: true,
        removedAt: null,
      },

      select: {
        id: true,
      },
    });

    if (!membership) {
      throw new ForbiddenException(
        'You are not an active member of this tenant',
      );
    }

    // ------------------------------------------------------------------------
    // Role must belong to this tenant.
    // ------------------------------------------------------------------------

    const role = await this.prisma.role.findFirst({
      where: {
        id: dto.roleId,

        tenantId,
        scope: 'TENANT',

        isActive: true,
        isDeleted: false,
      },

      select: {
        id: true,
      },
    });

    if (!role) {
      throw new NotFoundException('Tenant role not found');
    }

    // ------------------------------------------------------------------------
    // Permission must exist and be active.
    // ------------------------------------------------------------------------

    const permission = await this.prisma.permission.findFirst({
      where: {
        id: dto.permissionId,

        isActive: true,
        isDeleted: false,
      },

      select: {
        id: true,
      },
    });

    if (!permission) {
      throw new NotFoundException('Permission not found');
    }

    // ------------------------------------------------------------------------
    // Requesting user must have tenant permission to manage resources.
    // ------------------------------------------------------------------------

    const canManage = await this.prisma.tenantMemberRole.findFirst({
      where: {
        tenantMemberId: membership.id,

        isActive: true,
        removedAt: null,

        role: {
          scope: 'TENANT',
          tenantId,

          isActive: true,
          isDeleted: false,

          permissions: {
            some: {
              isActive: true,
              removedAt: null,

              permission: {
                slug: 'resource.permission.manage',

                isActive: true,
                isDeleted: false,
              },
            },
          },
        },
      },

      select: {
        id: true,
      },
    });

    const isSuperAdmin = await this.prisma.systemRoleUser.findFirst({
      where: {
        userId: requestingUserId,

        isActive: true,
        removedAt: null,

        role: {
          scope: 'SYSTEM',
          slug: 'super-admin',

          isActive: true,
          isDeleted: false,

          tenantId: null,
        },
      },

      select: {
        id: true,
      },
    });

    if (!canManage && !isSuperAdmin) {
      throw new ForbiddenException(
        'Missing permission: resource.permission.manage',
      );
    }

    // ------------------------------------------------------------------------
    // Prevent assigning a resource permission to a role that does not already
    // have the underlying permission.
    // ------------------------------------------------------------------------

    const rolePermission = await this.prisma.rolePermission.findFirst({
      where: {
        roleId: role.id,
        permissionId: permission.id,

        isActive: true,
        removedAt: null,
      },

      select: {
        id: true,
      },
    });

    if (!rolePermission) {
      throw new BadRequestException(
        'The role does not have the requested permission',
      );
    }

    // ------------------------------------------------------------------------
    // Existing assignment
    // ------------------------------------------------------------------------

    const existing = await this.prisma.roleResourcePermission.findFirst({
      where: {
        tenantId,

        roleId: role.id,
        permissionId: permission.id,

        resourceType,
        resourceId,
      },

      select: {
        id: true,
        isActive: true,
      },
    });

    if (existing?.isActive) {
      throw new ConflictException('Resource permission already exists');
    }

    // ------------------------------------------------------------------------
    // Restore previously removed assignment.
    // ------------------------------------------------------------------------

    if (existing) {
      return this.prisma.roleResourcePermission.update({
        where: {
          id: existing.id,
        },

        data: {
          isActive: true,
          removedAt: null,

          assignedAt: new Date(),
          assignedBy: requestingUserId,

          metadata: dto.metadata,
        },
      });
    }

    // ------------------------------------------------------------------------
    // Create
    // ------------------------------------------------------------------------

    return this.prisma.roleResourcePermission.create({
      data: {
        tenantId,

        roleId: role.id,
        permissionId: permission.id,

        resourceType,
        resourceId,

        assignedBy: requestingUserId,

        metadata: dto.metadata,
      },
    });
  }

  // ==========================================================================
  // REVOKE
  // ==========================================================================

  async revokePermission(
    requestingUserId: string,
    tenantId: string,
    roleId: string,
    permissionId: string,
    resourceType: string,
    resourceId: string,
  ): Promise<void> {
    const normalizedResourceType = resourceType.trim().toUpperCase();
    const normalizedResourceId = resourceId.trim();

    const assignment = await this.prisma.roleResourcePermission.findFirst({
      where: {
        tenantId,

        roleId,
        permissionId,

        resourceType: normalizedResourceType,
        resourceId: normalizedResourceId,

        isActive: true,
        removedAt: null,
      },

      select: {
        id: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException('Resource permission assignment not found');
    }

    const membership = await this.prisma.tenantMember.findFirst({
      where: {
        userId: requestingUserId,
        tenantId,

        isActive: true,
        removedAt: null,
      },

      select: {
        id: true,
      },
    });

    if (!membership) {
      throw new ForbiddenException(
        'You are not an active member of this tenant',
      );
    }

    const canManage = await this.prisma.tenantMemberRole.findFirst({
      where: {
        tenantMemberId: membership.id,

        isActive: true,
        removedAt: null,

        role: {
          scope: 'TENANT',
          tenantId,

          isActive: true,
          isDeleted: false,

          permissions: {
            some: {
              isActive: true,
              removedAt: null,

              permission: {
                slug: 'resource.permission.manage',

                isActive: true,
                isDeleted: false,
              },
            },
          },
        },
      },

      select: {
        id: true,
      },
    });

    const isSuperAdmin = await this.prisma.systemRoleUser.findFirst({
      where: {
        userId: requestingUserId,

        isActive: true,
        removedAt: null,

        role: {
          scope: 'SYSTEM',
          slug: 'super-admin',

          isActive: true,
          isDeleted: false,

          tenantId: null,
        },
      },

      select: {
        id: true,
      },
    });

    if (!canManage && !isSuperAdmin) {
      throw new ForbiddenException(
        'Missing permission: resource.permission.manage',
      );
    }

    await this.prisma.roleResourcePermission.update({
      where: {
        id: assignment.id,
      },

      data: {
        isActive: false,
        removedAt: new Date(),
      },
    });
  }
}
