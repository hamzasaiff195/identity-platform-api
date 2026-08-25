import { Module } from '@nestjs/common';

import { PermissionsController } from './permissions.controller';
import { PermissionsService } from './permissions.service';
import { AuditModule } from 'src/audit/audit.module';
import { AuthorizationModule } from 'src/authorization/authorization.module';
import { AiModule } from 'src/ai/ai.module';
import { AiIndexingService } from 'src/ai/indexing/ai-indexing.service';

@Module({
  imports: [AuditModule, AuthorizationModule, AiModule],
  controllers: [PermissionsController],
  providers: [PermissionsService, AiIndexingService],
  exports: [PermissionsService],
})
export class PermissionsModule {}
