import { Module } from '@nestjs/common';

import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { JwtService } from '@nestjs/jwt';
import { PasswordService } from 'src/auth/password.service';
import { EmailService } from 'src/email/email.service';
import { VerificationService } from 'src/verification/verification.service';
import { MailtrapProvider } from 'src/email/providers/mailtrap.provider';
import { ChallengeTokenService } from 'src/verification/challenge-token.service';
import { EmailModule } from '../../src/email/email.module';
import { AuditModule } from '../../src/audit/audit.module';

@Module({
  imports: [EmailModule, AuditModule],
  controllers: [UsersController],
  providers: [
    UsersService,
    JwtService,
    PasswordService,
    VerificationService,
    ChallengeTokenService,
  ],
  exports: [UsersService],
})
export class UsersModule {}
