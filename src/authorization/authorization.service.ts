import { ForbiddenException, Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuthorizationService {
  constructor(private readonly prisma: PrismaService) {}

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
    // Super admin bypasses tenant-level authorization.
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
}
