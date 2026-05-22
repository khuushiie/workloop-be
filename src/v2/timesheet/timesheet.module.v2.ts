import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TimesheetSchemaV2, TimesheetV2 } from './schemas';
import { TimesheetRepositoryV2 } from './timesheet.repository.v2';
import { TimesheetServiceV2 } from './timesheet.service.v2';
import { TimesheetControllerV2 } from './timesheet.controller.v2';
import { UsersModuleV2 } from '../users/users.module.v2';
import { FeatureFlagsModuleV2 } from '../feature-flags/feature-flags.module.v2';
import { WorkflowModuleV2 } from '../workflow/workflow.module.v2';
import { RbacModuleV2 } from '../rbac/rbac.module.v2';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: TimesheetV2.name, schema: TimesheetSchemaV2 }]),
    forwardRef(() => UsersModuleV2),
    FeatureFlagsModuleV2,
    WorkflowModuleV2,
    RbacModuleV2,
  ],
  controllers: [TimesheetControllerV2],
  providers: [TimesheetRepositoryV2, TimesheetServiceV2],
  exports: [MongooseModule, TimesheetRepositoryV2, TimesheetServiceV2],
})
export class TimesheetModuleV2 {}
