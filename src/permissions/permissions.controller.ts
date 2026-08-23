import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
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
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { Request } from 'express';

import { PermissionsService } from './permissions.service';
import { CreatePermissionDto } from './dto/create-permission.dto';
import { UpdatePermissionDto } from './dto/update-permission.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthorizationGuard } from '../authorization/guards/authorization.guard';
import { RequireSystemRole } from '../authorization/decorators/require-system-role.decorator';

@ApiTags('Permissions')
@ApiBearerAuth('access-token')
@Controller('permissions')
@UseGuards(JwtAuthGuard, AuthorizationGuard)
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  // ==========================================================================
  // GET ALL PERMISSIONS
  // ==========================================================================

  @Get()
  @RequireSystemRole('super-admin')
  @ApiOperation({
    summary: 'Get all permissions',
    description: 'Returns all active, non-deleted system permissions.',
  })
  @ApiOkResponse({
    description: 'Permissions retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'Only an authorized system administrator can access permissions.',
  })
  async findAll() {
    return this.permissionsService.findAll();
  }

  // ==========================================================================
  // GET ONE PERMISSION
  // ==========================================================================

  @Get(':id')
  @RequireSystemRole('super-admin')
  @ApiOperation({
    summary: 'Get permission',
    description: 'Returns a single active system permission by ID.',
  })
  @ApiParam({
    name: 'id',
    description: 'Permission UUID.',
    example: '24e924f6-1886-47bc-9255-56c673444589',
  })
  @ApiOkResponse({
    description: 'Permission retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'Only an authorized system administrator can access permissions.',
  })
  @ApiNotFoundResponse({
    description: 'Permission not found.',
  })
  async findOne(@Param('id') id: string) {
    return this.permissionsService.findOne(id);
  }

  // ==========================================================================
  // CREATE PERMISSION
  // ==========================================================================

  @Post()
  @RequireSystemRole('super-admin')
  @ApiOperation({
    summary: 'Create a permission',
    description: 'Creates a new global system permission.',
  })
  @ApiCreatedResponse({
    description: 'Permission created successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'Only an authorized system administrator can create permissions.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid permission data.',
  })
  @ApiConflictResponse({
    description: 'A permission with the same slug already exists.',
  })
  async create(@Req() req: any, @Body() dto: CreatePermissionDto) {
    const actorId = (req.user as any).sub;

    return this.permissionsService.create(actorId, dto);
  }

  // ==========================================================================
  // UPDATE PERMISSION
  // ==========================================================================

  @Patch(':id')
  @RequireSystemRole('super-admin')
  @ApiOperation({
    summary: 'Update a permission',
    description: 'Updates an existing global system permission.',
  })
  @ApiParam({
    name: 'id',
    description: 'Permission UUID.',
    example: '24e924f6-1886-47bc-9255-56c673444589',
  })
  @ApiOkResponse({
    description: 'Permission updated successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'Only an authorized system administrator can update permissions.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid permission data.',
  })
  @ApiConflictResponse({
    description: 'A permission with the same slug already exists.',
  })
  @ApiNotFoundResponse({
    description: 'Permission not found.',
  })
  async update(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdatePermissionDto,
  ) {
    const actorId = (req.user as any).sub;

    return this.permissionsService.update(actorId, id, dto);
  }

  // ==========================================================================
  // DELETE PERMISSION
  // ==========================================================================

  @Delete(':id')
  @RequireSystemRole('super-admin')
  @ApiOperation({
    summary: 'Delete a permission',
    description:
      'Soft deletes a system permission while preserving its database record.',
  })
  @ApiParam({
    name: 'id',
    description: 'Permission UUID.',
    example: '24e924f6-1886-47bc-9255-56c673444589',
  })
  @ApiOkResponse({
    description: 'Permission deleted successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'Only an authorized system administrator can delete permissions.',
  })
  @ApiNotFoundResponse({
    description: 'Permission not found.',
  })
  async remove(@Req() req: any, @Param('id') id: string) {
    const actorId = (req.user as any).sub;

    return this.permissionsService.remove(actorId, id);
  }
}
