import { Injectable } from "@nestjs/common";
import * as fs from "fs";
import * as path from "path";
import * as Handlebars from "handlebars";
// dynamic leave types; removed static enum import
import {
  RegularizationType,
  RegularizationTypeLabel,
} from "../attendance/schemas/attendance-regularization.schema";
import { Role } from "../common/enum/emailRole.enums";
import { EmailTemplates } from "src/common/enum/emailTemplates.enums";

@Injectable()
export class EmailHandlebarsService {
  private compileTemplate(fileName: string) {
    const filePath = path.join(__dirname, "email-templates", fileName);
    const templateSource = fs.readFileSync(filePath, "utf8");
    return Handlebars.compile(templateSource);
  }

  private capitalize(value: string): string {
    return value
      ? value?.charAt(0).toUpperCase() + value?.slice(1).toLowerCase()
      : "";
  }

  buildLeaveEmail(
    role: Role.APPLICANT | Role.HR,
    userName: string,
    leaveDates: string,
    leaveTypeLabel: string,
    recipientName?: string,
    leaveApprovalsUrl?: string,
  ): string {
    const template = this.compileTemplate(EmailTemplates.LEAVE_APPLY);
    const fallbackUrl = "https://hrms.stackmentalist.com/admin/leave-approvals";

    return template({
      userName: userName,
      leaveDates: leaveDates,
      leaveType: leaveTypeLabel,
      recipientName: recipientName?.trim() || "HR",
      leaveApprovalsUrl: leaveApprovalsUrl?.trim()?.toLowerCase() || fallbackUrl,

      isApplicant: role === Role.APPLICANT,
      isHR: role === Role.HR,
    });
  }

  buildLeaveApproveEmail(
    role: Role.APPLICANT | Role.HR,
    userName: string,
  ): string {
    const template = this.compileTemplate(EmailTemplates.LEAVE_APPROVE);

    return template({
      userName: userName,
      isApplicant: role === Role.APPLICANT,
      isHR: role === Role.HR,
    });
  }

  buildLeaveRejectedEmail(
    role: Role.APPLICANT | Role.HR,
    userName: string,
    rejectionReason: string,
  ): string {
    const template = this.compileTemplate(EmailTemplates.LEAVE_REJECT);

    return template({
      userName: userName,
      rejectionReason,
      isApplicant: role === Role.APPLICANT,
      isHR: role === Role.HR,
    });
  }

  buildBirthdayEmail(user: { firstName?: string; lastName?: string }): string {
    const template = this.compileTemplate(EmailTemplates.BIRTHDAY);

    return template({
      userName: `${user.firstName || ""} ${user.lastName || ""}`.trim(),
    });
  }

  buildAttendanceRegularizationEmail(
    role: Role.APPLICANT | Role.HR,
    userName: string,
    Date: string,
    checkInTime: string,
    checkOutTime: string,
    regularizationType: RegularizationType,
    regularizationReason: string,
    managerName?: string,
  ): string {
    const template = this.compileTemplate(
      EmailTemplates.ATTENDANCE_REGULARIZATION_APPLY,
    );

    return template({
      userName: userName,
      date: Date,
      checkInTime: checkInTime,
      checkOutTime: checkOutTime,
      regularizationType: RegularizationTypeLabel[regularizationType],
      regularizationReason: regularizationReason,
      managerName: managerName,

      isApplicant: role === Role.APPLICANT,
      isHR: role === Role.HR,
    });
  }

  buildAttendanceRegularizationApproveEmail(
    role: Role.APPLICANT | Role.HR,
    userName: string,
  ): string {
    const template = this.compileTemplate(
      EmailTemplates.ATTENDANCE_REGULARIZATION_APPROVE,
    );

    return template({
      userName: userName,
      isApplicant: role === Role.APPLICANT,
      isHR: role === Role.HR,
    });
  }

  buildAttendanceRegularizationRejectedEmail(
    role: Role.APPLICANT | Role.HR,
    userName: string,
    rejectionReason: string,
  ): string {
    const template = this.compileTemplate(
      EmailTemplates.ATTENDANCE_REGULARIZATION_REJECT,
    );

    return template({
      userName: userName,
      rejectionReason: rejectionReason,
      isApplicant: role === Role.APPLICANT,
      isHR: role === Role.HR,
    });
  }

  buildWorkAnniversaryEmail(user: {
    name: string;
    years: number;
    plural: boolean;
  }) {
    const template = this.compileTemplate(EmailTemplates.WORK_ANNIVERSARY);

    return template({
      name: user.name,
      years: user.years,
      plural: user.plural,
    });
  }

  buildMonthlyARReminderEmail(
    firstName: string,
    lastName: string,
    arRequestDetails: any[],
  ) {
    const template = this.compileTemplate(EmailTemplates.MONTHLY_AR_REMINDER);

    return template({
      firstName: this.capitalize(firstName),
      lastName: this.capitalize(lastName),
      arRequestDetails,
    });
  }

  buildMonthlyTimesheetReminderEmail(
    firstName: string,
    lastName: string,
    timesheetDetails: any[],
  ) {
    const template = this.compileTemplate(
      EmailTemplates.MONTHLY_TIMESHEET_REMINDER,
    );

    return template({
      firstName: this.capitalize(firstName),
      lastName: this.capitalize(lastName),
      timesheetDetails,
    });
  }

  buildDailyARReminderEmail(firstName: string, lastName: string, date: string) {
    const template = this.compileTemplate(EmailTemplates.DAILY_AR_REMINDER);

    return template({
      firstName: this.capitalize(firstName),
      lastName: this.capitalize(lastName),
      date,
    });
  }
}
