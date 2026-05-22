import { Module, forwardRef } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AttendanceController } from "./attendance.controller";
import { AttendanceService } from "./attendance.service";
import { RegularizationController } from "./regularization.controller";
import { RegularizationService } from "./regularization.service";
import { Attendance, AttendanceSchema } from "./schemas/attendance.schema";
import {
  AttendanceRegularization,
  AttendanceRegularizationSchema,
} from "./schemas/attendance-regularization.schema";
import { EmployeesModule } from "../employees/employees.module";
import { User, UserSchema } from "../users/schemas/user.schema";
import { UsersModule } from "../users/users.module";
import { EmailModule } from "../email/email.module";
import { RbacModule } from "../rbac/rbac.module";
import { WorkflowModule } from "../workflow/workflow.module";
import {
  FeatureFlag,
  FeatureFlagSchema,
} from "../kpi/schemas/feature-flag.schema";
import { HolidayModule } from "../holiday/holiday.module";
import { LeaveModule } from "../leave/leave.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Attendance.name, schema: AttendanceSchema },
      {
        name: AttendanceRegularization.name,
        schema: AttendanceRegularizationSchema,
      },
      { name: User.name, schema: UserSchema },
      { name: FeatureFlag.name, schema: FeatureFlagSchema },
    ]),
    UsersModule,
    EmailModule,
    EmployeesModule,
    RbacModule,
    WorkflowModule,
    HolidayModule,
    LeaveModule,
  ],
  controllers: [AttendanceController, RegularizationController],

  providers: [AttendanceService, RegularizationService],
  exports: [AttendanceService, RegularizationService],
})
export class AttendanceModule {}
