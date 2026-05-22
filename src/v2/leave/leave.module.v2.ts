import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { LeaveControllerV2 } from './leave.controller.v2';
import { LeaveServiceV2 } from './leave.service.v2';
import { LeaveRepositoryV2 } from './leave.repository.v2';
import {
  LeaveRequestSchemaV2,
  LeaveRequestV2,
  LeaveTransactionSchemaV2,
  LeaveTransactionV2,
} from './schemas';
import { WorkflowModuleV2 } from '../workflow/workflow.module.v2';
import { FeatureFlagsModuleV2 } from '../feature-flags/feature-flags.module.v2';
import { UsersModuleV2 } from '../users/users.module.v2';
import { MasterConfigModuleV2 } from '../master-config/master-config.module.v2';
import { HolidayModuleV2 } from '../holiday/holiday.module.v2';
import { EmailModuleV2 } from '../email';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';
import { OrganizationModuleV2 } from '../organization/organization.module.v2';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: LeaveRequestV2.name, schema: LeaveRequestSchemaV2 },
      { name: LeaveTransactionV2.name, schema: LeaveTransactionSchemaV2 },
    ]),
    WorkflowModuleV2,
    FeatureFlagsModuleV2,
    forwardRef(() => UsersModuleV2),
    MasterConfigModuleV2,
    HolidayModuleV2,
    EmailModuleV2,
    RbacModuleV2,
    OrganizationModuleV2,
  ],
  controllers: [LeaveControllerV2],
  providers: [LeaveServiceV2, LeaveRepositoryV2],
  exports: [LeaveServiceV2, LeaveRepositoryV2],
})
export class LeaveModuleV2 {}
