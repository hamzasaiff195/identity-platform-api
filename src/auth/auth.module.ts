import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { VerificationModule } from '../../src/verification/verification.module';
import { EmailService } from '../../src/email/email.service';
import { EmailModule } from 'src/email/email.module';
import { AuditModule } from 'src/audit/audit.module';

@Module({
  imports: [VerificationModule, EmailModule, AuditModule],

  controllers: [AuthController],

  providers: [
    AuthService,
    PasswordService,
    TokenService,
    JwtAuthGuard,
    EmailService,
  ],
})
export class AuthModule {}
