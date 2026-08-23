import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';

import {
  SYSTEM_ROLE_KEY,
  SYSTEM_ROLE_KEYS,
} from '../decorators/require-system-role.decorator';

import { TENANT_PERMISSION_KEY } from '../decorators/require-tenant-permission.decorator';

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const userId = request.user?.userId;

    console.log('========================================');
    console.log('AUTHORIZATION GUARD');
    console.log('userId:', userId);
    console.log('path:', request.path);
    console.log('========================================');

    if (!userId) {
      throw new ForbiddenException('Authenticated user not found');
    }

    // ============================================================
    // SYSTEM ROLE AUTHORIZATION
    // ============================================================

    const requiredSystemRole = this.reflector.getAllAndOverride<string>(
      SYSTEM_ROLE_KEY,
      [context.getHandler(), context.getClass()],
    );

    const requiredSystemRoles = this.reflector.getAllAndOverride<string[]>(
      SYSTEM_ROLE_KEYS,
      [context.getHandler(), context.getClass()],
    );

    if (requiredSystemRole || requiredSystemRoles) {
      const roles = requiredSystemRoles?.length
        ? requiredSystemRoles
        : [requiredSystemRole!];

      const systemRole = await this.prisma.systemRoleUser.findFirst({
        where: {
          userId,
          isActive: true,
          removedAt: null,
          role: {
            scope: 'SYSTEM',
            isActive: true,
            isDeleted: false,
            slug: {
              in: roles,
            },
          },
        },
        include: {
          role: true,
        },
      });

      console.log('Required system roles:', roles);
      console.log('System role found:', systemRole?.role?.slug ?? 'NONE');

      if (!systemRole) {
        throw new ForbiddenException('Required system role not found');
      }

      return true;
    }

    // ============================================================
    // CHECK SUPER ADMIN
    // ============================================================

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
        },
      },
      include: {
        role: true,
      },
    });

    console.log('Super Admin:', superAdmin?.role?.slug ?? 'NO');

    // Super Admin has system-wide access.
    // Tenant permissions do not need to be checked.
    if (superAdmin) {
      console.log('SUPER ADMIN BYPASS');
      return true;
    }

    // ============================================================
    // TENANT PERMISSION AUTHORIZATION
    // ============================================================

    const requiredPermission = this.reflector.getAllAndOverride<string>(
      TENANT_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    console.log('Required tenant permission:', requiredPermission ?? 'NONE');

    // No authorization metadata.
    if (!requiredPermission) {
      return true;
    }

    const tenantId = request.params?.tenantId;

    console.log('Tenant ID:', tenantId);

    if (!tenantId) {
      throw new ForbiddenException('Tenant ID is required for this operation');
    }

    // ============================================================
    // TENANT MEMBERSHIP
    // ============================================================

    const membership = await this.prisma.tenantMember.findFirst({
      where: {
        tenantId,
        userId,
        isActive: true,
        removedAt: null,
        tenant: {
          isActive: true,
          isDeleted: false,
        },
      },
    });

    if (!membership) {
      throw new ForbiddenException('User is not a member of this tenant');
    }

    // ============================================================
    // TENANT ROLE → PERMISSION
    // ============================================================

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
              permission: {
                slug: requiredPermission,
                isActive: true,
                isDeleted: false,
              },
            },
          },
        },
      },
    });

    if (!rolePermission) {
      throw new ForbiddenException(`Missing permission: ${requiredPermission}`);
    }

    return true;
  }
}
