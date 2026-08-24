import { Module } from '@nestjs/common';
import { TenantsService } from './tenants.service';
import { TenantsController } from './tenants.controller';
import { AuditModule } from '../../src/audit/audit.module';
import { AuthorizationModule } from 'src/authorization/authorization.module';

@Module({
  imports: [AuditModule, AuthorizationModule],
  controllers: [TenantsController],
  providers: [TenantsService],
})
export class TenantsModule {}
