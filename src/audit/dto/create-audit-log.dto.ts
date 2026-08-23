import {
  IsEnum,
  IsIP,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { AuditAction, AuditResource } from '@prisma/client';

export class CreateAuditLogDto {
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @IsOptional()
  @IsUUID()
  tenantId?: string;

  @IsEnum(AuditAction)
  action!: AuditAction;

  @IsEnum(AuditResource)
  resource!: AuditResource;

  @IsOptional()
  @IsUUID()
  resourceId?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @IsOptional()
  @IsIP()
  ipAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  userAgent?: string;
}
