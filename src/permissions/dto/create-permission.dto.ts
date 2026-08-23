import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreatePermissionDto {
  @ApiProperty({
    example: 'Read Tenant',
    description: 'Human-readable permission name.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({
    example: 'tenant.read',
    description: 'Globally unique permission slug.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  slug: string;

  @ApiPropertyOptional({
    example: 'Allows reading tenant information.',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiProperty({
    example: 'tenant',
    description: 'Resource this permission applies to.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  resource: string;

  @ApiProperty({
    example: 'read',
    description: 'Action allowed on the resource.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  action: string;
}
