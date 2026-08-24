import { Module } from '@nestjs/common';

import { AuditService } from './audit.service';
import { AuditController } from './audit.controller';

import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from 'src/authorization/authorization.module';

@Module({
  imports: [PrismaModule, AuthorizationModule],

  controllers: [AuditController],

  providers: [AuditService],

  exports: [AuditService],
})
export class AuditModule {}
