import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { LeaveService } from "./leave.service";
import { LeaveController } from "./leave.controller";
import { LeaveBalanceReportService } from "./leave-balance-report.service";
import {
  LeaveRequest,
  LeaveRequestSchema,
} from "./schemas/leave-request.schema";
import { LeaveCredit, LeaveCreditSchema } from "./schemas/leave-credit.schema";
import { LeaveDebit, LeaveDebitSchema } from "./schemas/leave-debit.schema";
import { User, UserSchema } from "../users/schemas/user.schema";
import { HolidayModule } from "../holiday/holiday.module";
import { UsersModule } from "../users/users.module";
import { Holiday, HolidaySchema } from "../holiday/schemas/holiday.schema";
import { EmailModule } from "../email/email.module";
import { LeaveAudit, LeaveAuditSchema } from "./schemas/leave-audit.schema";
import { RbacModule } from "../rbac/rbac.module";
import { LeaveValidationService } from "../common/services/leave-validation.service";
import { FiltersModule } from "../filters/filters.module";
import { WorkflowModule } from "../workflow/workflow.module";
import {
  FeatureFlag,
  FeatureFlagSchema,
} from "../kpi/schemas/feature-flag.schema";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: LeaveRequest.name, schema: LeaveRequestSchema },
      { name: LeaveCredit.name, schema: LeaveCreditSchema },
      { name: LeaveDebit.name, schema: LeaveDebitSchema },
      { name: LeaveAudit.name, schema: LeaveAuditSchema },
      { name: User.name, schema: UserSchema },
      { name: Holiday.name, schema: HolidaySchema },
      { name: FeatureFlag.name, schema: FeatureFlagSchema },
    ]),
    UsersModule,
    EmailModule,
    HolidayModule,
    RbacModule,
    FiltersModule,
    WorkflowModule,
  ],
  controllers: [LeaveController],
  providers: [LeaveService, LeaveBalanceReportService, LeaveValidationService],
  exports: [LeaveService, LeaveBalanceReportService],
})
export class LeaveModule {}
