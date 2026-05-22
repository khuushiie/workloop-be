import { Module } from '@nestjs/common';
import { AttendanceModuleV2 } from '../attendance/attendance.module.v2';
import { ReminderModuleV2 } from '../reminder/reminder.module.v2';
import { EmailModuleV2 } from '../email/email.module.v2';
import { SchedulerServiceV2 } from './scheduler.service.v2';
import { MasterConfigModuleV2 } from '../master-config';
import { MongooseModule } from '@nestjs/mongoose';
import { UserSchemaV2, UserV2 } from '../users';
import {
  LeaveModuleV2,
  LeaveRequestSchemaV2,
  LeaveRequestV2,
  LeaveTransactionSchemaV2,
  LeaveTransactionV2,
} from '../leave';
import { BillingModuleV2 } from '../billing/billing.module.v2';
import {
  OrganizationSchemaV2,
  OrganizationV2,
} from '../organization/schemas/organization.schema.v2';
import { HolidayModuleV2 } from '../holiday/holiday.module.v2';
import { OrganizationModuleV2 } from '../organization/organization.module.v2';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: UserV2.name, schema: UserSchemaV2 },
      { name: OrganizationV2.name, schema: OrganizationSchemaV2 },
      { name: LeaveRequestV2.name, schema: LeaveRequestSchemaV2 },
      { name: LeaveTransactionV2.name, schema: LeaveTransactionSchemaV2 },
    ]),
    AttendanceModuleV2,
    ReminderModuleV2,
    LeaveModuleV2,
    EmailModuleV2,
    MasterConfigModuleV2,
    BillingModuleV2,
    HolidayModuleV2,
    OrganizationModuleV2,
  ],
  controllers: [],
  providers: [SchedulerServiceV2],
  exports: [SchedulerServiceV2],
})
export class SchedulerModuleV2 {}
