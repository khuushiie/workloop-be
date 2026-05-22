import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EmailModuleV2 } from '../email/email.module.v2';
import { UsersModuleV2 } from '../users/users.module.v2';
import { LeaveModuleV2 } from '../leave/leave.module.v2';
import { TimesheetModuleV2 } from '../timesheet/timesheet.module.v2';
import { AttendanceModuleV2 } from '../attendance/attendance.module.v2';
import { UserSchemaV2, UserV2 } from '../users/schemas';
import { ReminderServiceV2 } from './reminder.service.v2';

@Module({
  imports: [
    AttendanceModuleV2,
    TimesheetModuleV2,
    EmailModuleV2,
    forwardRef(() => UsersModuleV2),
    LeaveModuleV2,
    MongooseModule.forFeature([{ name: UserV2.name, schema: UserSchemaV2 }]),
  ],
  providers: [ReminderServiceV2],
  exports: [ReminderServiceV2],
})
export class ReminderModuleV2 {}
