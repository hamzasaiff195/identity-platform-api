import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import { Reflector } from '@nestjs/core';

import { AuthorizationService } from '../authorization.service';

import {
  SYSTEM_ROLE_KEY,
  SYSTEM_ROLE_KEYS,
} from '../decorators/require-system-role.decorator';

import { TENANT_PERMISSION_KEY } from '../decorators/require-tenant-permission.decorator';

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authorizationService: AuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const userId = request.user?.userId;

    if (!userId) {
      throw new ForbiddenException('Authenticated user not found');
    }

    // ==========================================================================
    // SYSTEM ROLE
    // ==========================================================================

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

      const allowed = await this.authorizationService.hasAnySystemRole(
        userId,
        roles,
      );

      if (!allowed) {
        throw new ForbiddenException('Required system role not found');
      }

      return true;
    }

    // ==========================================================================
    // SUPER ADMIN
    // ==========================================================================

    const superAdmin = await this.authorizationService.isSuperAdmin(userId);

    if (superAdmin) {
      return true;
    }

    // ==========================================================================
    // TENANT PERMISSION
    // ==========================================================================

    const requiredPermission = this.reflector.getAllAndOverride<string>(
      TENANT_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No authorization metadata.
    if (!requiredPermission) {
      return true;
    }

    const tenantId = request.params?.tenantId;

    if (!tenantId) {
      throw new ForbiddenException('Tenant ID is required for this operation');
    }

    const allowed = await this.authorizationService.hasTenantPermission(
      userId,
      tenantId,
      requiredPermission,
    );

    if (!allowed) {
      throw new ForbiddenException(`Missing permission: ${requiredPermission}`);
    }

    return true;
  }
}
