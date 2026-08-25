import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import {
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class GrantResourcePermissionDto {
  @ApiProperty({
    description: 'The UUID of the role',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID()
  roleId: string;

  @ApiProperty({ description: 'The UUID of the permission' })
  @IsUUID()
  permissionId: string;

  @ApiProperty({
    description: 'The entity type',
    maxLength: 100,
    example: 'Project',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  resourceType: string;

  @ApiProperty({
    description: 'The unique identifier of the resource',
    maxLength: 255,
    example: 'proj_01gh',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  resourceId: string;

  @ApiPropertyOptional({
    description: 'Additional dynamic metadata',
    example: { ipRestriction: '192.168.1.1' },
  })
  @IsOptional()
  @IsObject()
  metadata?: Prisma.InputJsonValue;
}
