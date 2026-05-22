import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as Handlebars from 'handlebars';
import { Role } from '../common/enum/emailRole.enums';
import { EmailTemplatesV2 } from '../common/enum/emailTemplates.enums.v2';
import { TimesheetReminderDetail } from './template-mailer.service.v2';

@Injectable()
export class EmailHandlebarsServiceV2 {
  private compileTemplate(fileName: string) {
    const filePath = path.join(__dirname, 'email-templates', fileName);
    const templateSource = fs.readFileSync(filePath, 'utf8');
    return Handlebars.compile(templateSource);
  }

  private capitalize(value: string): string {
    return value ? value?.charAt(0).toUpperCase() + value?.slice(1).toLowerCase() : '';
  }

  /**
   * Build leave application email HTML for applicant or approver/HR.
   * @param recipientName - Greeting name for approver/HR (person receiving the email)
   * @param isAutoApproved - When true, shows auto-approved messaging to the applicant
   * @param leaveApprovalsUrl - Full URL for the leave approvals action link (org-specific subdomain)
   */
  buildLeaveEmail(
    role: Role.APPLICANT | Role.HR,
    userName: string,
    leaveDates: string,
    leaveType: string,
    recipientName?: string,
    isAutoApproved?: boolean,
    leaveApprovalsUrl?: string,
  ): string {
    const template = this.compileTemplate(EmailTemplatesV2.LEAVE_APPLY);
    const fallbackUrl = 'https://tsm-hrms.stackmentalist.com/admin/leave-approvals';
    return template({
      userName: userName,
      leaveDates: leaveDates,
      leaveType: leaveType,
      recipientName: recipientName?.trim() || 'HR',
      leaveApprovalsUrl: leaveApprovalsUrl?.trim()?.toLowerCase() || fallbackUrl,
      isAutoApproved: !!isAutoApproved,

      isApplicant: role === Role.APPLICANT,
      isHR: role === Role.HR,
    });
  }

  buildLeaveApproveEmail(role: Role.APPLICANT | Role.HR, userName: string): string {
    const template = this.compileTemplate(EmailTemplatesV2.LEAVE_APPROVE);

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
    const template = this.compileTemplate(EmailTemplatesV2.LEAVE_REJECT);

    return template({
      userName: userName,
      rejectionReason,
      isApplicant: role === Role.APPLICANT,
      isHR: role === Role.HR,
    });
  }

  buildBirthdayEmail(user: { firstName?: string; lastName?: string }): string {
    const template = this.compileTemplate(EmailTemplatesV2.BIRTHDAY);

    return template({
      userName: `${user.firstName || ''} ${user.lastName || ''}`.trim(),
    });
  }

  buildResetPasswordEmail(otp: string) {
    const template = this.compileTemplate(EmailTemplatesV2.RESET_PASSWORD_OTP);
    return template({ otp });
  }

  buildAttendanceRegularizationEmail(
    role: Role.APPLICANT | Role.HR,
    userName: string,
    Date: string,
    checkInTime: string,
    checkOutTime: string,
    regularizationType: string,
    regularizationReason: string,
    managerName?: string,
  ): string {
    const template = this.compileTemplate(EmailTemplatesV2.ATTENDANCE_REGULARIZATION_APPLY);

    return template({
      userName: userName,
      date: Date,
      checkInTime: checkInTime,
      checkOutTime: checkOutTime,
      regularizationType: regularizationType,
      regularizationReason: regularizationReason,
      managerName: managerName ? managerName : 'HR',

      isApplicant: role === Role.APPLICANT,
      isHR: role === Role.HR,
    });
  }

  buildAttendanceRegularizationApproveEmail(
    role: Role.APPLICANT | Role.HR,
    userName: string,
  ): string {
    const template = this.compileTemplate(EmailTemplatesV2.ATTENDANCE_REGULARIZATION_APPROVE);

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
    const template = this.compileTemplate(EmailTemplatesV2.ATTENDANCE_REGULARIZATION_REJECT);

    return template({
      userName: userName,
      rejectionReason: rejectionReason,
      isApplicant: role === Role.APPLICANT,
      isHR: role === Role.HR,
    });
  }

  buildWorkAnniversaryEmail(user: { name: string; years: number; plural: boolean }) {
    const template = this.compileTemplate(EmailTemplatesV2.WORK_ANNIVERSARY);

    return template({
      name: user.name,
      years: user.years,
      plural: user.plural,
    });
  }

  buildMonthlyARReminderEmail(firstName: string, lastName: string, arRequestDetails: unknown[]) {
    const template = this.compileTemplate(EmailTemplatesV2.MONTHLY_AR_REMINDER);

    return template({
      firstName: this.capitalize(firstName),
      lastName: this.capitalize(lastName),
      arRequestDetails,
    });
  }

  buildMonthlyTimesheetReminderEmail(
    firstName: string,
    lastName: string,
    timesheetDetails: TimesheetReminderDetail[],
  ) {
    const template = this.compileTemplate(EmailTemplatesV2.MONTHLY_TIMESHEET_REMINDER);

    return template({
      firstName: this.capitalize(firstName),
      lastName: this.capitalize(lastName),
      timesheetDetails,
    });
  }

  buildDailyARReminderEmail(firstName: string, lastName: string, date: string) {
    const template = this.compileTemplate(EmailTemplatesV2.DAILY_AR_REMINDER);

    return template({
      firstName: this.capitalize(firstName),
      lastName: this.capitalize(lastName),
      date,
    });
  }

  buildWelcomeNewJoinerEmail(params: {
    firstName: string;
    designation?: string;
    department?: string;
    joinDate: string;
    orgEmail: string;
  }): string {
    const template = this.compileTemplate(EmailTemplatesV2.WELCOME_NEW_JOINER);
    return template({
      firstName: this.capitalize(params.firstName),
      designation: params.designation || '',
      department: params.department || '',
      joinDate: params.joinDate,
      orgEmail: params.orgEmail,
    });
  }

  buildNewJoinerAnnouncementEmail(params: {
    newJoinerName: string;
    designation?: string;
    department?: string;
    joinDate: string;
    orgEmail: string;
  }): string {
    const template = this.compileTemplate(EmailTemplatesV2.NEW_JOINER_ANNOUNCEMENT);
    return template({
      newJoinerName: params.newJoinerName,
      designation: params.designation || '',
      department: params.department || '',
      joinDate: params.joinDate,
      orgEmail: params.orgEmail,
    });
  }

  buildBirthdayWishEmail(
    recipientName: string,
    senderName: string,
    customMessage: string,
    senderDesignation: string,
    orgEmail: string,
  ): string {
    const template = this.compileTemplate(EmailTemplatesV2.BIRTHDAY_WISH);
    return template({
      recipientName,
      senderName,
      customMessage,
      senderDesignation,
      orgEmail,
    });
  }

  buildAnniversaryWishEmail(
    recipientName: string,
    senderName: string,
    customMessage: string,
    years: number,
    plural: boolean,
    senderDesignation: string,
    orgEmail: string,
  ): string {
    const template = this.compileTemplate(EmailTemplatesV2.ANNIVERSARY_WISH);
    return template({
      recipientName,
      senderName,
      customMessage,
      years,
      plural,
      senderDesignation,
      orgEmail,
    });
  }

  /**
   * Build HTML for organization user request email (hr@ and operations@).
   */
  buildUserRequestEmail(params: {
    orgName: string;
    orgEmail: string;
    requestedCount: number;
    requesterName: string;
    requesterEmail: string;
    requestedAt: string;
  }): string {
    const template = this.compileTemplate(EmailTemplatesV2.USER_REQUEST);
    return template(params);
  }
}
