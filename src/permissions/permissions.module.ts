import { Module } from '@nestjs/common';

import { PermissionsController } from './permissions.controller';
import { PermissionsService } from './permissions.service';
import { AuditModule } from 'src/audit/audit.module';
import { AuthorizationModule } from 'src/authorization/authorization.module';

@Module({
  imports: [AuditModule, AuthorizationModule],
  controllers: [PermissionsController],
  providers: [PermissionsService],
  exports: [PermissionsService],
})
export class PermissionsModule {}
