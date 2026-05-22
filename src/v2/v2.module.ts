import { Module } from '@nestjs/common';
import { AuthModuleV2 } from './auth/auth.module.v2';
import { UsersModuleV2 } from './users/users.module.v2';
import { MasterConfigModuleV2 } from './master-config/master-config.module.v2';
import { AttendanceModuleV2 } from './attendance/attendance.module.v2';
import { WorkflowModuleV2 } from './workflow/workflow.module.v2';
import { FeatureFlagsModuleV2 } from './feature-flags/feature-flags.module.v2';
import { LeaveModuleV2 } from './leave/leave.module.v2';
import { HolidayModuleV2 } from './holiday/holiday.module.v2';
import { RbacModuleV2 } from './rbac/rbac.module.v2';
import { ResourceModuleV2 } from './resource-allocation/resource.module.v2';
import { TimesheetModuleV2 } from './timesheet/timesheet.module.v2';
import { KpiModuleV2 } from './kpi/kpi.module.v2';
import { EmployeeServiceModuleV2 } from './employee-service/employee-service.module.v2';
import { SurveyModuleV2 } from './survey/survey.module.v2';
import { FilesModuleV2 } from './files/files.module.v2';
import { EmailModuleV2 } from './email/email.module.v2';
import { OrganizationModuleV2 } from './organization/organization.module.v2';
import { BillingModuleV2 } from './billing/billing.module.v2';
import { ReminderModuleV2 } from './reminder';
import { SchedulerModuleV2 } from './scheduler/scheduler.module.v2';
import { ReferralModuleV2 } from './referral/referral.module.v2';
import { JobDescriptionModuleV2 } from './job-description/job-description.module.v2';
import { UserDocumentsModuleV2 } from './user-documents/user-documents.module.v2';
// import { AuditLogModuleV2 } from './audit-log/audit-log.module.v2';

/**
 * V2 Module - Entry point for all v2 API modules
 * This module aggregates all v2 sub-modules and exposes them under the /api/v2 prefix
 */
@Module({
  imports: [
    MasterConfigModuleV2,
    UsersModuleV2,
    AuthModuleV2,
    AttendanceModuleV2,
    WorkflowModuleV2,
    FeatureFlagsModuleV2,
    LeaveModuleV2,
    HolidayModuleV2,
    RbacModuleV2,
    ResourceModuleV2,
    TimesheetModuleV2,
    KpiModuleV2,
    EmployeeServiceModuleV2,
    SurveyModuleV2,
    FilesModuleV2,
    EmailModuleV2,
    OrganizationModuleV2,
    BillingModuleV2,
    ReminderModuleV2,
    SchedulerModuleV2,
    ReferralModuleV2,
    JobDescriptionModuleV2,
    UserDocumentsModuleV2,
    // AuditLogModuleV2,
  ],
  exports: [
    MasterConfigModuleV2,
    UsersModuleV2,
    AuthModuleV2,
    AttendanceModuleV2,
    WorkflowModuleV2,
    FeatureFlagsModuleV2,
    LeaveModuleV2,
    HolidayModuleV2,
    RbacModuleV2,
    ResourceModuleV2,
    TimesheetModuleV2,
    KpiModuleV2,
    EmployeeServiceModuleV2,
    SurveyModuleV2,
    FilesModuleV2,
    EmailModuleV2,
    OrganizationModuleV2,
    BillingModuleV2,
    ReminderModuleV2,
    SchedulerModuleV2,
    ReferralModuleV2,
    JobDescriptionModuleV2,
    UserDocumentsModuleV2,
    // AuditLogModuleV2,
  ],
})
export class V2Module {}
