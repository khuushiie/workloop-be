import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ReportsController } from "./reports.controller";
import { RegularizationService } from "../attendance/regularization.service";
import { LeaveBalanceReportService } from "../leave/leave-balance-report.service";

// Import schemas
import {
  AttendanceRegularization,
  AttendanceRegularizationSchema,
} from "../attendance/schemas/attendance-regularization.schema";
import {
  Attendance,
  AttendanceSchema,
} from "../attendance/schemas/attendance.schema";
import { User, UserSchema } from "../users/schemas/user.schema";
import {
  LeaveRequest,
  LeaveRequestSchema,
} from "../leave/schemas/leave-request.schema";
import {
  LeaveCredit,
  LeaveCreditSchema,
} from "../leave/schemas/leave-credit.schema";
import {
  LeaveDebit,
  LeaveDebitSchema,
} from "../leave/schemas/leave-debit.schema";
import {
  FeatureFlag,
  FeatureFlagSchema,
} from "../kpi/schemas/feature-flag.schema";
import { UsersModule } from "../users/users.module";
import { EmailModule } from "../email/email.module";
import { RbacModule } from "../rbac/rbac.module";
import { WorkflowModule } from "../workflow/workflow.module";
import { LeaveModule } from "src/leave/leave.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: AttendanceRegularization.name,
        schema: AttendanceRegularizationSchema,
      },
      { name: Attendance.name, schema: AttendanceSchema },
      { name: User.name, schema: UserSchema },
      { name: LeaveRequest.name, schema: LeaveRequestSchema },
      { name: LeaveCredit.name, schema: LeaveCreditSchema },
      { name: LeaveDebit.name, schema: LeaveDebitSchema },
      { name: FeatureFlag.name, schema: FeatureFlagSchema },
    ]),
    UsersModule,
    EmailModule,
    RbacModule,
    WorkflowModule,
    LeaveModule,
  ],
  controllers: [ReportsController],
  providers: [RegularizationService, LeaveBalanceReportService],
  exports: [RegularizationService, LeaveBalanceReportService],
})
export class ReportsModule {}
