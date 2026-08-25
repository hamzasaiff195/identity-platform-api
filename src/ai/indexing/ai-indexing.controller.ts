import { Controller, Param, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { AiIndexingService } from './ai-indexing.service';

@ApiTags('AI Indexing')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('ai/index')
export class AiIndexingController {
  constructor(private readonly aiIndexingService: AiIndexingService) {}

  @Post('tenant/:tenantId')
  @ApiOperation({
    summary: 'Index a tenant',
    description:
      'Indexes the tenant roles and permissions into the AI semantic search index.',
  })
  @ApiParam({
    name: 'tenantId',
    description: 'Tenant UUID',
    type: String,
    format: 'uuid',
  })
  @ApiResponse({
    status: 201,
    description: 'Tenant successfully indexed.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  @ApiResponse({
    status: 404,
    description: 'Tenant not found.',
  })
  async indexTenant(@Param('tenantId') tenantId: string) {
    return this.aiIndexingService.indexTenant(tenantId);
  }

  @Post('all')
  @ApiOperation({
    summary: 'Index all tenants',
    description: 'Indexes roles and permissions for every active tenant.',
  })
  @ApiResponse({
    status: 201,
    description: 'All active tenants successfully indexed.',
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
  })
  async indexAllTenants() {
    return this.aiIndexingService.indexAllTenants();
  }
}
