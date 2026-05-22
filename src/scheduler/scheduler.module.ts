import { Module } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";
import { SchedulerService } from "./scheduler.service";
import { SchedulerController } from "./scheduler.controller";
import { AttendanceModule } from "../attendance/attendance.module";
import { EmailModule } from "../email/email.module";
import { LeaveModule } from "../leave/leave.module";
import { MongooseModule } from "@nestjs/mongoose";
import { User, UserSchema } from "../users/schemas/user.schema";
import {
  LeaveCredit,
  LeaveCreditSchema,
} from "../leave/schemas/leave-credit.schema";
import {
  LeaveRequest,
  LeaveRequestSchema,
} from "../leave/schemas/leave-request.schema";
import { ReminderModule } from "src/reminder/reminder.module";
import {
  FeatureFlag,
  FeatureFlagSchema,
} from "../kpi/schemas/feature-flag.schema";

@Module({
  imports: [
    AttendanceModule,
    ReminderModule,
    EmailModule,
    LeaveModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: LeaveCredit.name, schema: LeaveCreditSchema },
      { name: LeaveRequest.name, schema: LeaveRequestSchema },
      { name: FeatureFlag.name, schema: FeatureFlagSchema },
    ]),
  ],
  controllers: [SchedulerController],
  providers: [SchedulerService],
  exports: [SchedulerService],
})
export class SchedulerModule {}
