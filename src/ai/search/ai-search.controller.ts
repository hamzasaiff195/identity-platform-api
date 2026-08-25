import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';

import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';

import { AiSearchService } from './ai-search.service';
import { AiSearchDto } from './dto/ai-search.dto';

type AuthenticatedRequest = Request & {
  user: {
    userId: string;
  };
};

@ApiTags('AI Search')
@ApiBearerAuth('access-token')
@Controller('ai/search')
@UseGuards(JwtAuthGuard)
export class AiSearchController {
  constructor(private readonly aiSearchService: AiSearchService) {}

  @Post()
  @ApiOperation({
    summary: 'Search AI knowledge',
    description:
      'Super admins may search across all tenants when tenantId is omitted. Normal users must provide a tenantId and have tenant.read permission for that tenant.',
  })
  @ApiResponse({
    status: 200,
    description: 'AI search completed successfully.',
  })
  @ApiBadRequestResponse({
    description: 'tenantId is required for non-super-admin users.',
  })
  @ApiUnauthorizedResponse({
    description: 'Authentication is required.',
  })
  @ApiForbiddenResponse({
    description:
      'The authenticated user does not have access to the requested tenant.',
  })
  async search(@Req() req: AuthenticatedRequest, @Body() dto: AiSearchDto) {
    return this.aiSearchService.search(
      req.user.userId,
      dto.query,
      dto.tenantId,
      dto.limit,
    );
  }
}
