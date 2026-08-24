import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { RolesService } from './roles.service';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthorizationGuard } from '../authorization/guards/authorization.guard';

import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';

@ApiTags('Roles')
@ApiBearerAuth('access-token')
@Controller('roles')
@UseGuards(JwtAuthGuard, AuthorizationGuard)
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  // ============================================================
  // CREATE TENANT ROLE
  // ============================================================

  @Post('tenants/:tenantId')
  @ApiOperation({
    summary: 'Create a tenant role',
    description:
      'Creates a new role inside a tenant. Requires tenant.role.create permission.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'UUID of the tenant.',
  })
  @ApiOkResponse({
    description: 'Tenant role created successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'Missing tenant.role.create permission.',
  })
  @ApiConflictResponse({
    description: 'A role with this slug already exists in the tenant.',
  })
  async createTenantRole(
    @Req() req: any,
    @Param('tenantId') tenantId: string,
    @Body() dto: CreateRoleDto,
  ) {
    return this.rolesService.createTenantRole(req.user.userId, tenantId, dto);
  }

  // ============================================================
  // GET TENANT ROLES
  // ============================================================

  @Get('tenants/:tenantId')
  @ApiOperation({
    summary: 'Get tenant roles',
    description: 'Returns all active roles belonging to the specified tenant.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'UUID of the tenant.',
  })
  @ApiOkResponse({
    description: 'Tenant roles retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'Missing tenant.role.read permission.',
  })
  async findAllForTenant(@Req() req: any, @Param('tenantId') tenantId: string) {
    return this.rolesService.findAllForTenant(req.user.userId, tenantId);
  }

  // ============================================================
  // GET SYSTEM ROLES
  // ============================================================

  @Get('system')
  @ApiOperation({
    summary: 'Get system roles',
    description:
      'Returns all active system-scoped roles. Only Super Admin can access this endpoint.',
  })
  @ApiOkResponse({
    description: 'System roles retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'Only Super Admin can access system roles.',
  })
  async findAllSystemRoles(@Req() req: any) {
    return this.rolesService.findAllSystemRoles(req.user.userId);
  }

  // ============================================================
  // GET SINGLE ROLE
  // ============================================================

  @Get(':roleId')
  @ApiOperation({
    summary: 'Get a role',
    description:
      'Returns a single system or tenant role depending on the role scope.',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID of the role.',
  })
  @ApiOkResponse({
    description: 'Role retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'The authenticated user is not authorized.',
  })
  @ApiNotFoundResponse({
    description: 'Role not found.',
  })
  async findOne(@Req() req: any, @Param('roleId') roleId: string) {
    return this.rolesService.findOne(req.user.userId, roleId);
  }

  // ============================================================
  // UPDATE TENANT ROLE
  // ============================================================

  @Put(':roleId')
  @ApiOperation({
    summary: 'Update a tenant role',
    description:
      'Updates a tenant role. System roles cannot be updated through this API.',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID of the role.',
  })
  @ApiOkResponse({
    description: 'Role updated successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'Missing tenant.role.update permission.',
  })
  @ApiConflictResponse({
    description: 'The role cannot be updated or the slug already exists.',
  })
  @ApiNotFoundResponse({
    description: 'Role not found.',
  })
  async update(
    @Req() req: any,
    @Param('roleId') roleId: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.rolesService.update(req.user.userId, roleId, dto);
  }

  // ============================================================
  // DELETE TENANT ROLE
  // ============================================================

  @Delete(':roleId')
  @ApiOperation({
    summary: 'Delete a tenant role',
    description:
      'Soft deletes a tenant role. The built-in tenant-admin role cannot be deleted.',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID of the role.',
  })
  @ApiOkResponse({
    description: 'Role deleted successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'Missing tenant.role.delete permission.',
  })
  @ApiConflictResponse({
    description: 'System roles and tenant-admin cannot be deleted.',
  })
  @ApiNotFoundResponse({
    description: 'Role not found.',
  })
  async remove(@Req() req: any, @Param('roleId') roleId: string) {
    return this.rolesService.remove(req.user.userId, roleId);
  }

  // ============================================================
  // ASSIGN TENANT ROLE TO USER
  // ============================================================

  @Post('tenants/:tenantId/users/:userId/roles/:roleId')
  @ApiOperation({
    summary: 'Assign tenant role to user',
    description: 'Assigns a tenant-scoped role to an active tenant member.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'UUID of the tenant.',
  })
  @ApiParam({
    name: 'userId',
    description: 'UUID of the target user.',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID of the tenant role.',
  })
  @ApiOkResponse({
    description: 'Tenant role assigned successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'Missing tenant.role.assign permission.',
  })
  @ApiNotFoundResponse({
    description: 'Tenant member or role was not found.',
  })
  @ApiConflictResponse({
    description: 'User already has this role.',
  })
  async assignTenantRole(
    @Req() req: any,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Param('roleId') roleId: string,
  ) {
    return this.rolesService.assignTenantRole(
      req.user.userId,
      tenantId,
      userId,
      roleId,
    );
  }

  // ============================================================
  // REMOVE TENANT ROLE FROM USER
  // ============================================================

  @Delete('tenants/:tenantId/users/:userId/roles/:roleId')
  @ApiOperation({
    summary: 'Remove tenant role from user',
    description:
      'Removes an active tenant role assignment from a tenant member.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'UUID of the tenant.',
  })
  @ApiParam({
    name: 'userId',
    description: 'UUID of the target user.',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID of the tenant role.',
  })
  @ApiOkResponse({
    description: 'Tenant role removed successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'Missing tenant.role.remove permission.',
  })
  @ApiNotFoundResponse({
    description: 'Tenant member or role assignment was not found.',
  })
  @ApiConflictResponse({
    description: 'The tenant-admin role cannot be removed.',
  })
  async removeTenantRole(
    @Req() req: any,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Param('roleId') roleId: string,
  ) {
    return this.rolesService.removeTenantRole(
      req.user.userId,
      tenantId,
      userId,
      roleId,
    );
  }

  // ============================================================
  // GET MEMBER ROLES
  // ============================================================

  @Get('tenants/:tenantId/users/:userId/roles')
  @ApiOperation({
    summary: 'Get tenant member roles',
    description: 'Returns all active tenant roles assigned to a user.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'UUID of the tenant.',
  })
  @ApiParam({
    name: 'userId',
    description: 'UUID of the user.',
  })
  @ApiOkResponse({
    description: 'Member roles retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'Missing tenant.role.read permission.',
  })
  @ApiNotFoundResponse({
    description: 'Tenant member not found.',
  })
  async findTenantMemberRoles(
    @Req() req: any,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
  ) {
    return this.rolesService.findTenantMemberRoles(
      req.user.userId,
      tenantId,
      userId,
    );
  }

  // ============================================================
  // GET MEMBER EFFECTIVE PERMISSIONS
  // ============================================================

  @Get('tenants/:tenantId/users/:userId/permissions')
  @ApiOperation({
    summary: 'Get member effective permissions',
    description:
      'Returns the effective permissions inherited from all active tenant roles assigned to the user.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'UUID of the tenant.',
  })
  @ApiParam({
    name: 'userId',
    description: 'UUID of the user.',
  })
  @ApiOkResponse({
    description: 'Effective permissions retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'Missing tenant.role.read permission.',
  })
  @ApiNotFoundResponse({
    description: 'Tenant member not found.',
  })
  async findTenantMemberPermissions(
    @Req() req: any,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
  ) {
    return this.rolesService.findTenantMemberPermissions(
      req.user.userId,
      tenantId,
      userId,
    );
  }

  // ============================================================
  // GET ROLE PERMISSIONS
  // ============================================================

  @Get(':roleId/permissions')
  @ApiOperation({
    summary: 'Get role permissions',
    description: 'Returns all active permissions assigned to a role.',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID of the role.',
  })
  @ApiOkResponse({
    description: 'Role permissions retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'The authenticated user is not authorized.',
  })
  @ApiNotFoundResponse({
    description: 'Role not found.',
  })
  async findRolePermissions(@Req() req: any, @Param('roleId') roleId: string) {
    return this.rolesService.findRolePermissions(req.user.userId, roleId);
  }

  // ============================================================
  // ASSIGN PERMISSION TO ROLE
  // ============================================================

  @Post(':roleId/permissions/:permissionId')
  @ApiOperation({
    summary: 'Assign permission to role',
    description:
      'Assigns a permission to a system or tenant role, subject to role management authorization.',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID of the role.',
  })
  @ApiParam({
    name: 'permissionId',
    description: 'UUID of the permission.',
  })
  @ApiOkResponse({
    description: 'Permission assigned to role successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'The authenticated user is not authorized.',
  })
  @ApiNotFoundResponse({
    description: 'Role or permission not found.',
  })
  @ApiConflictResponse({
    description: 'Permission is already assigned to this role.',
  })
  async assignPermissionToRole(
    @Req() req: any,
    @Param('roleId') roleId: string,
    @Param('permissionId') permissionId: string,
  ) {
    return this.rolesService.assignPermissionToRole(
      req.user.userId,
      roleId,
      permissionId,
    );
  }

  // ============================================================
  // REMOVE PERMISSION FROM ROLE
  // ============================================================

  @Delete(':roleId/permissions/:permissionId')
  @ApiOperation({
    summary: 'Remove permission from role',
    description: 'Soft removes a permission assignment from a role.',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID of the role.',
  })
  @ApiParam({
    name: 'permissionId',
    description: 'UUID of the permission.',
  })
  @ApiOkResponse({
    description: 'Permission removed from role successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'The authenticated user is not authorized.',
  })
  @ApiNotFoundResponse({
    description: 'Role, permission, or assignment not found.',
  })
  async removePermissionFromRole(
    @Req() req: any,
    @Param('roleId') roleId: string,
    @Param('permissionId') permissionId: string,
  ) {
    return this.rolesService.removePermissionFromRole(
      req.user.userId,
      roleId,
      permissionId,
    );
  }
}
