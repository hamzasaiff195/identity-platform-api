import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import {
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

import { SystemRolesService } from './system-roles.service';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

import { AuthorizationGuard } from '../authorization/guards/authorization.guard';

import { RequireSystemRole } from '../authorization/decorators/require-system-role.decorator';

@ApiTags('System Roles')
@ApiBearerAuth('access-token')
@Controller('system-roles')
@UseGuards(JwtAuthGuard, AuthorizationGuard)
@RequireSystemRole('super-admin')
export class SystemRolesController {
  constructor(private readonly systemRolesService: SystemRolesService) {}

  // ==========================================================================
  // ASSIGN SYSTEM ROLE
  // ==========================================================================

  @Post('users/:userId/roles/:roleId')
  @ApiOperation({
    summary: 'Assign a system role to a user',
    description:
      'Assigns an existing system-scoped role to a user. Only SUPER_ADMIN users can perform this operation.',
  })
  @ApiParam({
    name: 'userId',
    description: 'UUID of the user who will receive the system role.',
    example: '24e924f6-1886-47bc-9255-56c673444589',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID of the system role to assign.',
    example: 'a8c6e8a1-6f1c-4a7d-9b0e-123456789abc',
  })
  @ApiCreatedResponse({
    description: 'System role assigned successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'The authenticated user does not have the required SUPER_ADMIN system role.',
  })
  @ApiNotFoundResponse({
    description: 'User or system role was not found.',
  })
  @ApiConflictResponse({
    description: 'The user already has this system role.',
  })
  async assignRole(
    @Req() req: any,
    @Param('userId') userId: string,
    @Param('roleId') roleId: string,
  ) {
    return this.systemRolesService.assignRole(req.user.id, userId, roleId);
  }

  // ==========================================================================
  // REMOVE SYSTEM ROLE
  // ==========================================================================

  @Delete('users/:userId/roles/:roleId')
  @ApiOperation({
    summary: 'Remove a system role from a user',
    description:
      'Removes an active system role assignment from a user. Only SUPER_ADMIN users can perform this operation.',
  })
  @ApiParam({
    name: 'userId',
    description: 'UUID of the user.',
    example: '24e924f6-1886-47bc-9255-56c673444589',
  })
  @ApiParam({
    name: 'roleId',
    description: 'UUID of the system role.',
    example: 'a8c6e8a1-6f1c-4a7d-9b0e-123456789abc',
  })
  @ApiOkResponse({
    description: 'System role removed successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'The authenticated user does not have the required SUPER_ADMIN system role.',
  })
  @ApiNotFoundResponse({
    description: 'System role assignment was not found.',
  })
  async removeRole(
    @Req() req: any,
    @Param('userId') userId: string,
    @Param('roleId') roleId: string,
  ) {
    return this.systemRolesService.removeRole(userId, roleId, req.user.id);
  }

  // ==========================================================================
  // GET USER SYSTEM ROLES
  // ==========================================================================

  @Get('users/:userId')
  @ApiOperation({
    summary: 'Get user system roles',
    description:
      'Returns the active system roles assigned to a specific user. Only SUPER_ADMIN users can access this endpoint.',
  })
  @ApiParam({
    name: 'userId',
    description: 'UUID of the user.',
    example: '24e924f6-1886-47bc-9255-56c673444589',
  })
  @ApiOkResponse({
    description: 'System roles assigned to the user retrieved successfully.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'The authenticated user does not have the required SUPER_ADMIN system role.',
  })
  @ApiNotFoundResponse({
    description: 'User not found.',
  })
  async findUserRoles(@Param('userId') userId: string) {
    return this.systemRolesService.findUserRoles(userId);
  }
}
