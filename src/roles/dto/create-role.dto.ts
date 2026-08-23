import { IsEnum, IsOptional, IsString, IsUUID, Length } from 'class-validator';

import { RoleScope } from '@prisma/client';

export class CreateRoleDto {
  @IsString()
  @Length(2, 100)
  name: string;

  @IsString()
  @Length(2, 100)
  slug: string;

  @IsOptional()
  @IsString()
  @Length(0, 500)
  description?: string;

  @IsEnum(RoleScope)
  scope: RoleScope;

  @IsOptional()
  @IsUUID()
  tenantId?: string;
}
