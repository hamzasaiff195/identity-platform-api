import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class GetResourcePermissionsDto {
  @ApiPropertyOptional({
    description: 'Filter by Role UUID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsOptional()
  @IsUUID()
  roleId?: string;

  @ApiPropertyOptional({
    description: 'Filter by Permission UUID',
    example: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
  })
  @IsOptional()
  @IsUUID()
  permissionId?: string;

  @ApiPropertyOptional({
    description: 'Filter by entity resource type',
    example: 'Project',
  })
  @IsOptional()
  @IsString()
  resourceType?: string;

  @ApiPropertyOptional({
    description: 'Filter by specific resource ID',
    example: 'proj_01gh',
  })
  @IsOptional()
  @IsString()
  resourceId?: string;

  @ApiPropertyOptional({
    description: 'Filter status using string ("true" or "false")',
    enum: ['true', 'false'],
    example: 'true',
  })
  @IsOptional()
  @IsString()
  isActive?: string;
}
