import { Module } from '@nestjs/common';
import { RolesController } from './roles.controller';
import { RolesService } from './roles.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { AuditModule } from 'src/audit/audit.module';
import { AiModule } from 'src/ai/ai.module';
import { AiIndexingService } from '../../src/ai/indexing/ai-indexing.service';

@Module({
  imports: [PrismaModule, AuthorizationModule, AuditModule, AiModule],
  controllers: [RolesController],
  providers: [RolesService, AiIndexingService],
  exports: [RolesService],
})
export class RolesModule {}
