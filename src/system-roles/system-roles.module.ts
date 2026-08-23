import { Module } from '@nestjs/common';

import { SystemRolesService } from './system-roles.service';
import { SystemRolesController } from './system-roles.controller';
import { AuthorizationModule } from '../../src/authorization/authorization.module';
import { AuditModule } from '../../src/audit/audit.module';

@Module({
  imports: [AuthorizationModule, AuditModule],
  controllers: [SystemRolesController],

  providers: [SystemRolesService],

  exports: [SystemRolesService],
})
export class SystemRolesModule {}
