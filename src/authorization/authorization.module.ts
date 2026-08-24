import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module';

import { AuthorizationService } from './authorization.service';
import { AuthorizationGuard } from './guards/authorization.guard';

@Module({
  imports: [PrismaModule],

  providers: [AuthorizationService, AuthorizationGuard],

  exports: [AuthorizationService, AuthorizationGuard],
})
export class AuthorizationModule {}
