import { Module } from '@nestjs/common';
import { TenantsService } from './tenants.service';
import { TenantsController } from './tenants.controller';
import { AuditModule } from '../../src/audit/audit.module';
import { AuthorizationModule } from 'src/authorization/authorization.module';
import { AiModule } from '../../src/ai/ai.module';
import { AiIndexingService } from 'src/ai/indexing/ai-indexing.service';

@Module({
  imports: [AuditModule, AuthorizationModule, AiModule],
  controllers: [TenantsController],
  providers: [TenantsService, AiIndexingService],
})
export class TenantsModule {}
