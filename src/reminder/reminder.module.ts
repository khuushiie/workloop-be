import { Module } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";
import { AttendanceModule } from "../attendance/attendance.module";
import { EmailModule } from "../email/email.module";
import { LeaveModule } from "../leave/leave.module";
import { MongooseModule } from "@nestjs/mongoose";
import { User, UserSchema } from "../users/schemas/user.schema";
import { ReminderService } from "./reminder.service";
import { UsersModule } from "../users/users.module";
import { TimesheetModule } from "../timesheet/timesheet.module";

@Module({
  imports: [
    AttendanceModule,
    TimesheetModule,
    EmailModule,
    UsersModule,
    LeaveModule,
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
  ],
  providers: [ReminderService],
  exports: [ReminderService],
})
export class ReminderModule {}
