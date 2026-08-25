import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ConfigModule } from '@nestjs/config';
import { VerificationModule } from './verification/verification.module';
import { EmailModule } from './email/email.module';
import { AppJwtModule } from './auth/jwt-auth.module';
import { TenantsModule } from './tenants/tenants.module';
import { RolesModule } from './roles/roles.module';
import { PermissionsModule } from './permissions/permissions.module';
import { AuthorizationModule } from './authorization/authorization.module';
import { SystemRolesModule } from './system-roles/system-roles.module';
import { AuditModule } from './audit/audit.module';
import { AiModule } from './ai/ai.module';
import { AiSearchModule } from './ai/search/ai-search.module';
import { EmbeddingModule } from './ai/embeddings/embedding.module';
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    AuthModule,
    AppJwtModule,
    UsersModule,
    VerificationModule,
    EmailModule,
    TenantsModule,
    RolesModule,
    PermissionsModule,
    AuthorizationModule,
    SystemRolesModule,
    AuditModule,
    AiModule,
    AiSearchModule,
    EmbeddingModule,
  ],

  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
