import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module';

import { AuthorizationService } from './authorization.service';
import { ResourceAuthorizationService } from './resource-authorization.service';

import { AuthorizationGuard } from './guards/authorization.guard';
import { ResourceAuthorizationGuard } from './guards/resource-authorization.guard';

import { AuthorizationController } from './authorization.controller';

@Module({
  imports: [PrismaModule],

  providers: [
    AuthorizationService,
    AuthorizationGuard,
    ResourceAuthorizationService,
    ResourceAuthorizationGuard,
  ],

  controllers: [AuthorizationController],

  exports: [
    AuthorizationService,
    AuthorizationGuard,
    ResourceAuthorizationService,
    ResourceAuthorizationGuard,
  ],
})
export class AuthorizationModule {}
