import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogSchemaV2, AuditLogV2 } from './schemas/audit-log.schema.v2';
import { UserProfileSchemaV2, UserProfileV2 } from '../users/schemas/user-profile.schema.v2';
import { AuditLogControllerV2 } from './audit-log.controller.v2';
import { AuditLogServiceV2 } from './audit-log.service.v2';
import { AuditLogRepositoryV2 } from './audit-log.repository.v2';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AuditLogV2.name, schema: AuditLogSchemaV2 },
      { name: UserProfileV2.name, schema: UserProfileSchemaV2 },
    ]),
    forwardRef(() => RbacModuleV2),
  ],
  controllers: [AuditLogControllerV2],
  providers: [AuditLogServiceV2, AuditLogRepositoryV2],
  exports: [AuditLogServiceV2],
})
export class AuditLogModuleV2 {}
