import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

export class AiSearchDto {
  @ApiProperty({
    example: 'manager permissions',
  })
  @IsString()
  query: string;

  @ApiPropertyOptional({
    description:
      'Tenant ID. Required for normal users. Optional for super admins.',
    example: '9b992927-69fe-45b8-bfdd-4849622b3f94',
  })
  @IsOptional()
  @IsUUID()
  tenantId?: string;

  @ApiPropertyOptional({
    example: 10,
    default: 10,
    minimum: 1,
    maximum: 50,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
