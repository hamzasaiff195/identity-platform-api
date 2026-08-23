import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { TenantsService } from './tenants.service';

import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { AddTenantMemberDto } from './dto/add-tenant-member.dto';
import { TenantQueryDto } from './dto/tenant-query.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

import { AuthorizationGuard } from '../authorization/guards/authorization.guard';

import { RequireSystemRole } from '../authorization/decorators/require-system-role.decorator';

import { RequireTenantPermission } from '../authorization/decorators/require-tenant-permission.decorator';

@ApiTags('Tenants')
@ApiBearerAuth('access-token')
@Controller('tenants')
@UseGuards(JwtAuthGuard, AuthorizationGuard)
export class TenantsController {
  constructor(private readonly tenantService: TenantsService) {}

  // ==========================================================================
  // CREATE TENANT
  // ==========================================================================

  @Post()
  @RequireSystemRole('super-admin')
  @ApiOperation({
    summary: 'Create a tenant',
    description:
      'Creates a new tenant and automatically adds the authenticated system administrator as an active member.',
  })
  @ApiCreatedResponse({
    description: 'Tenant created successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description: 'Only an authorized system administrator can create tenants.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid tenant data.',
  })
  @ApiConflictResponse({
    description: 'A tenant with the same slug already exists.',
  })
  async create(@Req() req: any, @Body() dto: CreateTenantDto) {
    console.log('REQIEST -------------', req);
    return this.tenantService.create(req.user.userId, dto);
  }

  // ==========================================================================
  // GET MY TENANTS
  // ==========================================================================

  @Get()
  @ApiOperation({
    summary: 'Get my tenants',
    description:
      'Returns active tenants where the authenticated user is an active member.',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    example: 1,
    description: 'Page number.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    example: 10,
    description: 'Number of tenants per page.',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    example: 'acme',
    description: 'Search tenants by name, slug, or contact email.',
  })
  @ApiOkResponse({
    description: 'User tenants retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  async findAll(@Req() req: any, @Query() query: TenantQueryDto) {
    return this.tenantService.findAllForUser(req.user.userId, query);
  }

  // ==========================================================================
  // GET ONE TENANT
  // ==========================================================================

  @Get(':tenantId')
  @RequireTenantPermission('tenant.read')
  @ApiOperation({
    summary: 'Get tenant',
    description:
      'Returns a tenant if the authenticated user has tenant.read permission.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'Tenant UUID.',
    example: '24e924f6-1886-47bc-9255-56c673444589',
  })
  @ApiOkResponse({
    description: 'Tenant retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'The authenticated user does not have permission to read this tenant.',
  })
  @ApiNotFoundResponse({
    description: 'Tenant not found.',
  })
  async findOne(@Req() req: any, @Param('tenantId') tenantId: string) {
    return this.tenantService.findOneForUser(req.user.userId, tenantId);
  }

  // ==========================================================================
  // UPDATE TENANT
  // ==========================================================================

  @Patch(':tenantId')
  @RequireTenantPermission('tenant.update')
  @ApiOperation({
    summary: 'Update tenant',
    description:
      'Updates tenant information. Only users with the tenant.update permission can perform this operation.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'Tenant UUID.',
    example: '24e924f6-1886-47bc-9255-56c673444589',
  })
  @ApiOkResponse({
    description: 'Tenant updated successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'The authenticated user does not have tenant.update permission.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid tenant data.',
  })
  @ApiConflictResponse({
    description: 'A tenant with the same slug already exists.',
  })
  @ApiNotFoundResponse({
    description: 'Tenant not found.',
  })
  async update(
    @Req() req: any,
    @Param('tenantId') tenantId: string,
    @Body() dto: UpdateTenantDto,
  ) {
    return this.tenantService.update(req.user.userId, tenantId, dto);
  }

  // ==========================================================================
  // GET TENANT MEMBERS
  // ==========================================================================

  @Get(':tenantId/members')
  @RequireTenantPermission('tenant.member.read')
  @ApiOperation({
    summary: 'Get tenant members',
    description: 'Returns active members of a tenant.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'Tenant UUID.',
    example: '24e924f6-1886-47bc-9255-56c673444589',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    example: 1,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    example: 10,
  })
  @ApiQuery({
    name: 'search',
    required: false,
    example: 'user@example.com',
    description: 'Search tenant members by email.',
  })
  @ApiOkResponse({
    description: 'Tenant members retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'The authenticated user does not have permission to read tenant members.',
  })
  @ApiNotFoundResponse({
    description: 'Tenant not found.',
  })
  async findMembers(
    @Req() req: any,
    @Param('tenantId') tenantId: string,
    @Query() query: TenantQueryDto,
  ) {
    return this.tenantService.findMembers(req.user.userId, tenantId, query);
  }

  // ==========================================================================
  // ADD TENANT MEMBER
  // ==========================================================================

  @Post(':tenantId/members')
  @RequireTenantPermission('tenant.member.add')
  @ApiOperation({
    summary: 'Add a tenant member',
    description: 'Adds an existing user to a tenant.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'Tenant UUID.',
    example: '24e924f6-1886-47bc-9255-56c673444589',
  })
  @ApiCreatedResponse({
    description: 'User added to tenant successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'The authenticated user does not have permission to add tenant members.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid request.',
  })
  @ApiConflictResponse({
    description: 'User is already a member of the tenant.',
  })
  @ApiNotFoundResponse({
    description: 'Tenant or user not found.',
  })
  async addMember(
    @Req() req: any,
    @Param('tenantId') tenantId: string,
    @Body() dto: AddTenantMemberDto,
  ) {
    return this.tenantService.addMember(req.user.userId, tenantId, dto.userId);
  }

  // ==========================================================================
  // REMOVE TENANT MEMBER
  // ==========================================================================

  @Delete(':tenantId/members/:userId')
  @RequireTenantPermission('tenant.member.remove')
  @ApiOperation({
    summary: 'Remove a tenant member',
    description:
      'Removes a user from a tenant by deactivating their membership.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'Tenant UUID.',
  })
  @ApiParam({
    name: 'userId',
    description: 'User UUID.',
  })
  @ApiOkResponse({
    description: 'User removed from tenant successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'The authenticated user does not have permission to remove tenant members.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid request.',
  })
  @ApiNotFoundResponse({
    description: 'Tenant or tenant member not found.',
  })
  async removeMember(
    @Req() req: any,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
  ) {
    return this.tenantService.removeMember(req.user.userId, tenantId, userId);
  }
}
