import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

import { GrantResourcePermissionDto } from './dto/grant-resource-permission.dto';
import { GetResourcePermissionsDto } from './dto/get-resource-permissions.dto';
import { RemoveResourcePermissionDto } from './dto/remove-resource-permission.dto';

@Injectable()
export class AuthorizationService {
  constructor(private readonly prisma: PrismaService) {}

  // ==========================================================================
  // CONSTANTS
  // ==========================================================================

  private readonly RESOURCE_PERMISSION_MANAGE = 'resource-permission:manage';

  // ==========================================================================
  // SYSTEM ROLE
  // ==========================================================================

  async isSuperAdmin(userId: string): Promise<boolean> {
    const assignment = await this.prisma.systemRoleUser.findFirst({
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

    return !!assignment;
  }

  async hasSystemRole(userId: string, roleSlug: string): Promise<boolean> {
    const assignment = await this.prisma.systemRoleUser.findFirst({
      where: {
        userId,
        isActive: true,
        removedAt: null,

        role: {
          scope: 'SYSTEM',
          slug: roleSlug,
          isActive: true,
          isDeleted: false,
          tenantId: null,
        },
      },

      select: {
        id: true,
      },
    });

    return !!assignment;
  }

  async hasAnySystemRole(
    userId: string,
    roleSlugs: string[],
  ): Promise<boolean> {
    if (!roleSlugs.length) {
      return false;
    }

    const assignment = await this.prisma.systemRoleUser.findFirst({
      where: {
        userId,
        isActive: true,
        removedAt: null,

        role: {
          scope: 'SYSTEM',

          slug: {
            in: roleSlugs,
          },

          isActive: true,
          isDeleted: false,
          tenantId: null,
        },
      },

      select: {
        id: true,
      },
    });

    return !!assignment;
  }

  // ==========================================================================
  // TENANT MEMBERSHIP
  // ==========================================================================

  async isTenantMember(userId: string, tenantId: string): Promise<boolean> {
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

    return !!membership;
  }

  // ==========================================================================
  // TENANT PERMISSION
  // ==========================================================================

  async hasTenantPermission(
    userId: string,
    tenantId: string,
    permissionSlug: string,
  ): Promise<boolean> {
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

    const rolePermission = await this.prisma.tenantMemberRole.findFirst({
      where: {
        tenantMemberId: membership.id,
        isActive: true,
        removedAt: null,

        role: {
          tenantId,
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

      select: {
        id: true,
      },
    });

    return !!rolePermission;
  }

  // ==========================================================================
  // TENANT AUTHORIZATION
  // ==========================================================================

  async canAccessTenant(
    userId: string,
    tenantId: string,
    permissionSlug: string,
  ): Promise<boolean> {
    // System super-admin bypasses tenant-level authorization.
    if (await this.isSuperAdmin(userId)) {
      return true;
    }

    return this.hasTenantPermission(userId, tenantId, permissionSlug);
  }

  // ==========================================================================
  // ASSERTIONS
  // ==========================================================================

  async assertSystemRole(userId: string, roleSlug: string): Promise<void> {
    const allowed = await this.hasSystemRole(userId, roleSlug);

    if (!allowed) {
      throw new ForbiddenException('Required system role not found');
    }
  }

  async assertTenantPermission(
    userId: string,
    tenantId: string,
    permissionSlug: string,
  ): Promise<void> {
    const allowed = await this.canAccessTenant(
      userId,
      tenantId,
      permissionSlug,
    );

    if (!allowed) {
      throw new ForbiddenException(`Missing permission: ${permissionSlug}`);
    }
  }

  // ==========================================================================
  // RESOURCE AUTHORIZATION
  // ==========================================================================

  async hasResourcePermission(
    userId: string,
    tenantId: string,
    resourceType: string,
    resourceId: string,
    permissionSlug: string,
  ): Promise<boolean> {
    // ------------------------------------------------------------------------
    // SUPER ADMIN
    // ------------------------------------------------------------------------

    if (await this.isSuperAdmin(userId)) {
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
    // ROLE + RESOURCE PERMISSION
    // ------------------------------------------------------------------------

    const resourcePermission =
      await this.prisma.roleResourcePermission.findFirst({
        where: {
          tenantId,

          resourceType,
          resourceId,

          isActive: true,
          removedAt: null,

          permission: {
            slug: permissionSlug,
            isActive: true,
            isDeleted: false,
          },

          role: {
            tenantId,
            scope: 'TENANT',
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

    return !!resourcePermission;
  }

  // ==========================================================================
  // RESOURCE ACCESS
  // ==========================================================================

  async canAccessResource(
    userId: string,
    tenantId: string,
    resourceType: string,
    resourceId: string,
    permissionSlug: string,
  ): Promise<boolean> {
    return this.hasResourcePermission(
      userId,
      tenantId,
      resourceType,
      resourceId,
      permissionSlug,
    );
  }

  // ==========================================================================
  // ASSERT RESOURCE PERMISSION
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
  // GRANT RESOURCE PERMISSION
  // ==========================================================================

  async grantResourcePermission(
    requestingUserId: string,
    tenantId: string,
    dto: GrantResourcePermissionDto,
  ) {
    // ------------------------------------------------------------------------
    // AUTHORIZATION
    // ------------------------------------------------------------------------

    await this.assertTenantPermission(
      requestingUserId,
      tenantId,
      this.RESOURCE_PERMISSION_MANAGE,
    );

    // ------------------------------------------------------------------------
    // TENANT
    // ------------------------------------------------------------------------

    const tenant = await this.prisma.tenant.findFirst({
      where: {
        id: tenantId,
        isActive: true,
        isDeleted: false,
      },

      select: {
        id: true,
      },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    // ------------------------------------------------------------------------
    // ROLE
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
        tenantId: true,
        scope: true,
      },
    });

    if (!role) {
      throw new NotFoundException('Tenant role not found');
    }

    // ------------------------------------------------------------------------
    // PERMISSION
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
    // REQUESTING USER
    // ------------------------------------------------------------------------

    const requestingUser = await this.prisma.user.findFirst({
      where: {
        id: requestingUserId,
        isDeleted: false,
      },

      select: {
        id: true,
      },
    });

    if (!requestingUser) {
      throw new NotFoundException('Requesting user not found');
    }

    // ------------------------------------------------------------------------
    // EXISTING ASSIGNMENT
    // ------------------------------------------------------------------------

    const existing = await this.prisma.roleResourcePermission.findUnique({
      where: {
        tenantId_roleId_permissionId_resourceType_resourceId: {
          tenantId,
          roleId: dto.roleId,
          permissionId: dto.permissionId,
          resourceType: dto.resourceType,
          resourceId: dto.resourceId,
        },
      },
    });

    // ------------------------------------------------------------------------
    // ALREADY ACTIVE
    // ------------------------------------------------------------------------

    if (existing?.isActive) {
      throw new ConflictException(
        'This resource permission has already been granted',
      );
    }

    // ------------------------------------------------------------------------
    // RESTORE SOFT-DELETED ASSIGNMENT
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

          ...(dto.metadata !== undefined
            ? {
                metadata: dto.metadata,
              }
            : {}),
        },

        include: {
          role: true,
          permission: true,
          tenant: true,
        },
      });
    }

    // ------------------------------------------------------------------------
    // CREATE NEW ASSIGNMENT
    // ------------------------------------------------------------------------

    return this.prisma.roleResourcePermission.create({
      data: {
        tenantId,
        roleId: dto.roleId,
        permissionId: dto.permissionId,
        resourceType: dto.resourceType,
        resourceId: dto.resourceId,
        isActive: true,
        assignedAt: new Date(),
        assignedBy: requestingUserId,

        ...(dto.metadata !== undefined
          ? {
              metadata: dto.metadata,
            }
          : {}),
      },

      include: {
        role: true,
        permission: true,
        tenant: true,
      },
    });
  }

  // ==========================================================================
  // GET RESOURCE PERMISSIONS
  // ==========================================================================

  async getResourcePermissions(
    requestingUserId: string,
    tenantId: string,
    dto: GetResourcePermissionsDto,
  ) {
    // ------------------------------------------------------------------------
    // AUTHORIZATION
    // ------------------------------------------------------------------------

    await this.assertTenantPermission(
      requestingUserId,
      tenantId,
      this.RESOURCE_PERMISSION_MANAGE,
    );

    // ------------------------------------------------------------------------
    // TENANT
    // ------------------------------------------------------------------------

    const tenant = await this.prisma.tenant.findFirst({
      where: {
        id: tenantId,
        isActive: true,
        isDeleted: false,
      },

      select: {
        id: true,
      },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    // ------------------------------------------------------------------------
    // FILTERS
    // ------------------------------------------------------------------------

    const where = {
      tenantId,

      isActive: dto.isActive !== undefined ? dto.isActive === 'true' : true,

      ...(dto.roleId
        ? {
            roleId: dto.roleId,
          }
        : {}),

      ...(dto.permissionId
        ? {
            permissionId: dto.permissionId,
          }
        : {}),

      ...(dto.resourceType
        ? {
            resourceType: dto.resourceType,
          }
        : {}),

      ...(dto.resourceId
        ? {
            resourceId: dto.resourceId,
          }
        : {}),
    };

    // ------------------------------------------------------------------------
    // QUERY
    // ------------------------------------------------------------------------

    return this.prisma.roleResourcePermission.findMany({
      where,

      orderBy: {
        assignedAt: 'desc',
      },

      include: {
        role: true,
        permission: true,
        tenant: true,
      },
    });
  }

  // ==========================================================================
  // REMOVE RESOURCE PERMISSION
  // ==========================================================================

  async removeResourcePermission(
    requestingUserId: string,
    tenantId: string,
    dto: RemoveResourcePermissionDto,
  ) {
    // ------------------------------------------------------------------------
    // AUTHORIZATION
    // ------------------------------------------------------------------------

    await this.assertTenantPermission(
      requestingUserId,
      tenantId,
      this.RESOURCE_PERMISSION_MANAGE,
    );

    // ------------------------------------------------------------------------
    // TENANT
    // ------------------------------------------------------------------------

    const tenant = await this.prisma.tenant.findFirst({
      where: {
        id: tenantId,
        isActive: true,
        isDeleted: false,
      },

      select: {
        id: true,
      },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    // ------------------------------------------------------------------------
    // ROLE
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
    // PERMISSION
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
    // EXISTING ASSIGNMENT
    // ------------------------------------------------------------------------

    const assignment = await this.prisma.roleResourcePermission.findUnique({
      where: {
        tenantId_roleId_permissionId_resourceType_resourceId: {
          tenantId,
          roleId: dto.roleId,
          permissionId: dto.permissionId,
          resourceType: dto.resourceType,
          resourceId: dto.resourceId,
        },
      },

      select: {
        id: true,
        isActive: true,
      },
    });

    if (!assignment) {
      throw new NotFoundException('Resource permission assignment not found');
    }

    // ------------------------------------------------------------------------
    // ALREADY REMOVED
    // ------------------------------------------------------------------------

    if (!assignment.isActive) {
      throw new ConflictException(
        'Resource permission has already been removed',
      );
    }

    // ------------------------------------------------------------------------
    // SOFT DELETE
    // ------------------------------------------------------------------------

    return this.prisma.roleResourcePermission.update({
      where: {
        id: assignment.id,
      },

      data: {
        isActive: false,
        removedAt: new Date(),
      },

      include: {
        role: true,
        permission: true,
        tenant: true,
      },
    });
  }
}
