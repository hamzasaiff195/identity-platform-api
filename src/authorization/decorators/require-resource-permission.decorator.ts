import { SetMetadata } from '@nestjs/common';

export const RESOURCE_PERMISSION_KEY = 'resource_permission';

export interface ResourcePermissionMetadata {
  /**
   * Tenant ID route parameter.
   *
   * Example:
   * @RequireResourcePermission({
   *   tenantIdParam: 'tenantId',
   *   ...
   * })
   */
  tenantIdParam?: string;

  /**
   * Resource type used by RoleResourcePermission.
   *
   * Example: "Project"
   */
  resourceType: string;

  /**
   * Route parameter containing the resource ID.
   *
   * Example:
   * @Patch(':projectId')
   * resourceIdParam: 'projectId'
   */
  resourceIdParam: string;

  /**
   * Permission slug.
   *
   * Example: "project.update"
   */
  permission: string;
}

export const RequireResourcePermission = (
  metadata: ResourcePermissionMetadata,
) => SetMetadata(RESOURCE_PERMISSION_KEY, metadata);
