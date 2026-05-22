import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { OrganizationSchemaV2, OrganizationV2 } from './schemas/organization.schema.v2';
import {
  WeekOffConfigHistorySchemaV2,
  WeekOffConfigHistoryV2,
} from './schemas/week-off-config-history.schema.v2';
import {
  OrganizationPermissionSchemaV2,
  OrganizationPermissionV2,
} from './schemas/organization-permission.schema.v2';
import {
  OrganizationUserRequestSchemaV2,
  OrganizationUserRequestV2,
} from './schemas/organization-user-request.schema.v2';
import { OrganizationControllerV2 } from './organization.controller.v2';
import { OrganizationServiceV2 } from './organization.service.v2';
import { OrganizationRepositoryV2 } from './organization.repository.v2';
import { OrganizationUserRequestRepositoryV2 } from './organization-user-request.repository.v2';
import { MasterConfigModuleV2 } from '../master-config/master-config.module.v2';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';
import { EmailModuleV2 } from '../email/email.module.v2';
import { FilesModuleV2 } from '../files/files.module.v2';
import { BillingModuleV2 } from '../billing/billing.module.v2';
import { UserSchemaV2, UserV2 } from '../users/schemas/user.schema.v2';
import {
  MasterConfigSchemaV2,
  MasterConfigV2,
} from '../master-config/schemas/master-config.schema.v2';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: OrganizationV2.name, schema: OrganizationSchemaV2 },
      {
        name: OrganizationPermissionV2.name,
        schema: OrganizationPermissionSchemaV2,
      },
      {
        name: OrganizationUserRequestV2.name,
        schema: OrganizationUserRequestSchemaV2,
      },
      { name: UserV2.name, schema: UserSchemaV2 },
      { name: MasterConfigV2.name, schema: MasterConfigSchemaV2 },
      {
        name: WeekOffConfigHistoryV2.name,
        schema: WeekOffConfigHistorySchemaV2,
      },
    ]),
    forwardRef(() => MasterConfigModuleV2),
    forwardRef(() => RbacModuleV2),
    forwardRef(() => EmailModuleV2),
    forwardRef(() => BillingModuleV2),
    FilesModuleV2,
  ],
  controllers: [OrganizationControllerV2],
  providers: [OrganizationServiceV2, OrganizationRepositoryV2, OrganizationUserRequestRepositoryV2],
  exports: [OrganizationServiceV2, OrganizationRepositoryV2, OrganizationUserRequestRepositoryV2],
})
export class OrganizationModuleV2 {}
