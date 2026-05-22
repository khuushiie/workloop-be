import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import {
  AttendanceRegularizationSchemaV2,
  AttendanceRegularizationV2,
  AttendanceSchemaV2,
  AttendanceV2,
} from './schemas';

import { AttendanceRepositoryV2 } from './attendance.repository.v2';
import { AttendanceServiceV2 } from './attendance.service.v2';
import { AttendanceControllerV2 } from './attendance.controller.v2';
import { RegularizationControllerV2 } from './regularization.controller.v2';
import { RegularizationRepositoryV2 } from './regularization.repository.v2';
import { RegularizationServiceV2 } from './regularization.service.v2';
import { MasterConfigModuleV2 } from '../master-config/master-config.module.v2';
import { UsersModuleV2 } from '../users/users.module.v2';
import { WorkflowModuleV2 } from '../workflow/workflow.module.v2';
import { FeatureFlagsModuleV2 } from '../feature-flags/feature-flags.module.v2';
import { LeaveModuleV2 } from '../leave/leave.module.v2';
import { HolidayModuleV2 } from '../holiday/holiday.module.v2';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';
import { EmailModuleV2 } from '../email';
import { OrganizationModuleV2 } from '../organization/organization.module.v2';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AttendanceV2.name, schema: AttendanceSchemaV2 },
      {
        name: AttendanceRegularizationV2.name,
        schema: AttendanceRegularizationSchemaV2,
      },
    ]),
    MasterConfigModuleV2,
    forwardRef(() => UsersModuleV2),
    WorkflowModuleV2,
    FeatureFlagsModuleV2,
    LeaveModuleV2,
    HolidayModuleV2,
    RbacModuleV2,
    EmailModuleV2,
    forwardRef(() => OrganizationModuleV2),
  ],
  controllers: [AttendanceControllerV2, RegularizationControllerV2],
  providers: [
    AttendanceRepositoryV2,
    AttendanceServiceV2,
    RegularizationRepositoryV2,
    RegularizationServiceV2,
  ],
  exports: [
    MongooseModule,
    AttendanceRepositoryV2,
    AttendanceServiceV2,
    RegularizationRepositoryV2,
    RegularizationServiceV2,
  ],
})
export class AttendanceModuleV2 {}
