import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import {
  FeatureFlag,
  FeatureFlagSchema,
} from "../kpi/schemas/feature-flag.schema";
import { RbacModule } from "../rbac/rbac.module";
import { User, UserSchema } from "../users/schemas/user.schema";
import { UsersRepository } from "../users/users.repository";
import { UsersModule } from "../users/users.module";
import { WorkflowModule } from "../workflow/workflow.module";
import { Timesheet, TimesheetSchema } from "./schemas/timesheet.schema";
import { TimesheetController } from "./timesheet.controller";
import { TimesheetService } from "./timesheet.service";
import {
  Attendance,
  AttendanceSchema,
} from "src/attendance/schemas/attendance.schema";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Timesheet.name, schema: TimesheetSchema },
      { name: FeatureFlag.name, schema: FeatureFlagSchema },
      { name: User.name, schema: UserSchema },
      { name: Attendance.name, schema: AttendanceSchema },
    ]),
    WorkflowModule,
    RbacModule,
    UsersModule,
  ],
  controllers: [TimesheetController],
  providers: [TimesheetService, UsersRepository],
  exports: [TimesheetService],
})
export class TimesheetModule {}
