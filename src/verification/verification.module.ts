import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module';
import { EmailModule } from '../email/email.module';

import { VerificationController } from './verification.controller';
import { VerificationService } from './verification.service';
import { TokenService } from '../../src/auth/token.service';
import { JwtService } from '@nestjs/jwt';
import { ChallengeTokenService } from './challenge-token.service';
import { VerificationCleanupService } from './verification-cleanup.service';
import { AuditModule } from '../../src/audit/audit.module';

@Module({
  imports: [PrismaModule, EmailModule, AuditModule],

  controllers: [VerificationController],

  providers: [
    VerificationService,
    ChallengeTokenService,
    VerificationCleanupService,
    TokenService,
    JwtService,
  ],

  exports: [VerificationService],
})
export class VerificationModule {}
