import { Module } from '@nestjs/common';
import { AuthorizationGuard } from './guards/authorization.guard';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  providers: [AuthorizationGuard],
  exports: [AuthorizationGuard],
})
export class AuthorizationModule {}
