import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AuthorizationService } from '../authorization.service';
import {
  RESOURCE_PERMISSION_KEY,
  ResourcePermissionMetadata,
} from '../decorators/require-resource-permission.decorator';

import type { AuthenticatedRequest } from '../../auth/types/authenticated-request';

@Injectable()
export class ResourceAuthorizationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authorizationService: AuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // ------------------------------------------------------------------------
    // METADATA
    // ------------------------------------------------------------------------

    const metadata =
      this.reflector.getAllAndOverride<ResourcePermissionMetadata>(
        RESOURCE_PERMISSION_KEY,
        [context.getHandler(), context.getClass()],
      );

    // If the endpoint doesn't require resource authorization,
    // don't interfere with the request.
    if (!metadata) {
      return true;
    }

    // ------------------------------------------------------------------------
    // REQUEST
    // ------------------------------------------------------------------------

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.user?.userId) {
      throw new ForbiddenException('Authenticated user not found');
    }

    // ------------------------------------------------------------------------
    // ROUTE PARAMS
    // ------------------------------------------------------------------------

    const params = request.params as Record<string, string | undefined>;

    const tenantIdParam = metadata.tenantIdParam ?? 'tenantId';

    const tenantId = params[tenantIdParam];

    if (!tenantId) {
      throw new InternalServerErrorException(
        `Missing tenant route parameter: ${tenantIdParam}`,
      );
    }

    const resourceId = params[metadata.resourceIdParam];

    if (!resourceId) {
      throw new InternalServerErrorException(
        `Missing resource route parameter: ${metadata.resourceIdParam}`,
      );
    }

    // ------------------------------------------------------------------------
    // RESOURCE AUTHORIZATION
    // ------------------------------------------------------------------------

    await this.authorizationService.assertResourcePermission(
      request.user.userId,
      tenantId,
      metadata.resourceType,
      resourceId,
      metadata.permission,
    );

    return true;
  }
}
