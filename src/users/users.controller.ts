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
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { Request } from 'express';

import { UsersService } from './users.service';
import { ListUsersDto } from './dto/list-users.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { CreateUserDto } from './dto/create-user.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('Users')
@ApiBearerAuth('access-token')
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // ==========================================================================
  // CREATE USER
  // ==========================================================================

  @Post()
  @ApiOperation({
    summary: 'Create a user',
    description: 'Creates a new password-based user account.',
  })
  @ApiBody({
    type: CreateUserDto,
  })
  @ApiResponse({
    status: 201,
    description: 'User created successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request data.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  @ApiResponse({
    status: 409,
    description: 'Email is already in use.',
  })
  async createUser(@Req() req: any, @Body() createUserDto: CreateUserDto) {
    return this.usersService.createUser(req.user.id, createUserDto);
  }

  // ==========================================================================
  // GET ALL USERS
  // ==========================================================================

  @Get()
  @ApiOperation({
    summary: 'List users',
    description:
      'Returns a paginated list of users. Supports search by email and filtering by user status.',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    example: 1,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    example: 20,
  })
  @ApiQuery({
    name: 'search',
    required: false,
    example: 'john@example.com',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED'],
  })
  @ApiResponse({
    status: 200,
    description: 'Users retrieved successfully.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  async findAll(@Query() query: ListUsersDto) {
    return this.usersService.findAll(query);
  }

  // ==========================================================================
  // GET ONE USER
  // ==========================================================================

  @Get(':id')
  @ApiOperation({
    summary: 'Get a user',
    description: 'Returns a single active user by ID.',
  })
  @ApiParam({
    name: 'id',
    description: 'User ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'User retrieved successfully.',
  })
  @ApiResponse({
    status: 401,
    description: 'Authentication required.',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found.',
  })
  async getUser(@Param('id') id: string) {
    return this.usersService.getUserById(id);
  }

  // ==========================================================================
  // UPDATE USER STATUS
  // ==========================================================================

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Update user status',
    description:
      'Changes the status of a user. Suspended and inactive users have their active sessions revoked.',
  })
  @ApiParam({
    name: 'id',
    description: 'User ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiBody({
    type: UpdateUserStatusDto,
  })
  @ApiResponse({
    status: 200,
    description: 'User status updated successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid user status.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found.',
  })
  async updateStatus(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updateUserStatusDto: UpdateUserStatusDto,
  ) {
    return this.usersService.updateStatus(req.user.id, id, updateUserStatusDto);
  }

  // ==========================================================================
  // REVOKE USER SESSIONS
  // ==========================================================================

  @Post(':id/sessions/revoke')
  @ApiOperation({
    summary: 'Force logout a user',
    description:
      'Revokes all active sessions belonging to the specified user. The user will be required to authenticate again on all devices.',
  })
  @ApiParam({
    name: 'id',
    description: 'User ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'All active sessions were revoked.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found.',
  })
  async revokeSessions(@Req() req: any, @Param('id') id: string) {
    return this.usersService.revokeUserSessions(req.user.id, id);
  }

  // ==========================================================================
  // RESTORE USER
  // ==========================================================================

  @Post(':id/restore')
  @ApiOperation({
    summary: 'Restore a user',
    description:
      'Restores a previously soft-deleted user and sets the account status to ACTIVE.',
  })
  @ApiParam({
    name: 'id',
    description: 'User ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'User restored successfully.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  @ApiResponse({
    status: 404,
    description: 'Deleted user not found.',
  })
  async restoreUser(@Req() req: any, @Param('id') id: string) {
    return this.usersService.restoreUser(req.user.id, id);
  }

  // ==========================================================================
  // DELETE USER
  // ==========================================================================

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a user',
    description:
      'Soft-deletes the user and revokes all of the user’s active sessions.',
  })
  @ApiParam({
    name: 'id',
    description: 'User ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'User deleted successfully.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found.',
  })
  async deleteUser(@Req() req: any, @Param('id') id: string) {
    return this.usersService.deleteUser(req.user.id, id);
  }

  // ==========================================================================
  // UPDATE USER
  // ==========================================================================

  @Patch(':id')
  @ApiOperation({
    summary: 'Update user',
    description:
      'Updates the user email and/or password. Changing the password revokes all existing sessions.',
  })
  @ApiParam({
    name: 'id',
    description: 'User ID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiBody({
    type: UpdateUserDto,
  })
  @ApiResponse({
    status: 200,
    description: 'User updated successfully.',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request data.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found.',
  })
  @ApiResponse({
    status: 409,
    description: 'Email is already in use or no fields were provided.',
  })
  async updateUser(
    @Req() req: any,
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return this.usersService.updateUser(req.user.id, id, updateUserDto);
  }
}
