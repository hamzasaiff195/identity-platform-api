import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { AuthorizationService } from './authorization.service';

import { GrantResourcePermissionDto } from './dto/grant-resource-permission.dto';
import { GetResourcePermissionsDto } from './dto/get-resource-permissions.dto';
import { RemoveResourcePermissionDto } from './dto/remove-resource-permission.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/types/authenticated-request';

@ApiTags('Authorization')
@ApiBearerAuth()
@Controller('authorization/resources/permissions')
@UseGuards(JwtAuthGuard)
export class AuthorizationController {
  constructor(private readonly authorizationService: AuthorizationService) {}

  // ==========================================================================
  // GRANT RESOURCE PERMISSION
  // ==========================================================================

  @Post(':tenantId')
  @ApiOperation({
    summary: 'Grant a permission to a role for a specific resource',
    description:
      'Grants a permission to a tenant role for a specific resource instance. ' +
      'The role and permission must be valid and belong to the specified tenant context.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'Tenant UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiBody({
    type: GrantResourcePermissionDto,
  })
  @ApiResponse({
    status: 201,
    description: 'Resource permission granted successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request data.',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required.',
  })
  @ApiResponse({
    status: 403,
    description: 'User is not authorized to manage resource permissions.',
  })
  @ApiResponse({
    status: 404,
    description: 'Tenant, role, or permission not found.',
  })
  @ApiResponse({
    status: 409,
    description: 'The resource permission is already active.',
  })
  async grantResourcePermission(
    @Req() request: AuthenticatedRequest,
    @Param('tenantId') tenantId: string,
    @Body() dto: GrantResourcePermissionDto,
  ) {
    return this.authorizationService.grantResourcePermission(
      request.user.userId,
      tenantId,
      dto,
    );
  }

  // ==========================================================================
  // GET RESOURCE PERMISSIONS
  // ==========================================================================

  @Get(':tenantId')
  @ApiOperation({
    summary: 'Get resource permissions',
    description:
      'Returns resource-level permissions for the specified tenant. ' +
      'Results can be filtered by role, permission, resource type, resource ID, and active status.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'Tenant UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiQuery({
    name: 'roleId',
    required: false,
    description: 'Filter by role UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiQuery({
    name: 'permissionId',
    required: false,
    description: 'Filter by permission UUID',
    example: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
  })
  @ApiQuery({
    name: 'resourceType',
    required: false,
    description: 'Filter by resource/entity type',
    example: 'Project',
  })
  @ApiQuery({
    name: 'resourceId',
    required: false,
    description: 'Filter by specific resource ID',
    example: 'proj_01gh',
  })
  @ApiQuery({
    name: 'isActive',
    required: false,
    enum: ['true', 'false'],
    description: 'Filter by active status',
    example: 'true',
  })
  @ApiResponse({
    status: 200,
    description: 'Resource permissions retrieved successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid query parameters.',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required.',
  })
  @ApiResponse({
    status: 403,
    description: 'User is not authorized to view resource permissions.',
  })
  @ApiResponse({
    status: 404,
    description: 'Tenant not found.',
  })
  async getResourcePermissions(
    @Req() request: AuthenticatedRequest,
    @Param('tenantId') tenantId: string,
    @Query() dto: GetResourcePermissionsDto,
  ) {
    return this.authorizationService.getResourcePermissions(
      request.user.userId,
      tenantId,
      dto,
    );
  }

  // ==========================================================================
  // REMOVE RESOURCE PERMISSION
  // ==========================================================================

  @Delete(':tenantId')
  @ApiOperation({
    summary: 'Remove a resource permission',
    description:
      'Revokes a resource-level permission from a role. ' +
      'The record is soft-deleted by setting it inactive and recording the removal timestamp.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'Tenant UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiBody({
    type: RemoveResourcePermissionDto,
  })
  @ApiResponse({
    status: 200,
    description: 'Resource permission removed successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request data.',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required.',
  })
  @ApiResponse({
    status: 403,
    description: 'User is not authorized to manage resource permissions.',
  })
  @ApiResponse({
    status: 404,
    description:
      'Tenant, role, permission, or resource permission assignment not found.',
  })
  @ApiResponse({
    status: 409,
    description: 'Resource permission has already been removed.',
  })
  async removeResourcePermission(
    @Req() request: AuthenticatedRequest,
    @Param('tenantId') tenantId: string,
    @Body() dto: RemoveResourcePermissionDto,
  ) {
    return this.authorizationService.removeResourcePermission(
      request.user.userId,
      tenantId,
      dto,
    );
  }
}
