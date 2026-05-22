/**
 * Defines every email scenario in the system.
 * Each value is a "slot" that an admin can bind to a visual builder template
 * via the EmailConfig screen. When no binding exists the system falls back
 * to the corresponding static .hbs file.
 */
export enum EmailTemplateType {
  LEAVE_APPLY = 'LEAVE_APPLY',
  LEAVE_APPROVE = 'LEAVE_APPROVE',
  LEAVE_REJECT = 'LEAVE_REJECT',
  AR_APPLY = 'AR_APPLY',
  AR_APPROVE = 'AR_APPROVE',
  AR_REJECT = 'AR_REJECT',
  BIRTHDAY = 'BIRTHDAY',
  WORK_ANNIVERSARY = 'WORK_ANNIVERSARY',
  RESET_PASSWORD_OTP = 'RESET_PASSWORD_OTP',
  DAILY_AR_REMINDER = 'DAILY_AR_REMINDER',
  MONTHLY_AR_REMINDER = 'MONTHLY_AR_REMINDER',
  MONTHLY_TIMESHEET_REMINDER = 'MONTHLY_TIMESHEET_REMINDER',
  USER_REQUEST = 'USER_REQUEST',
}

/** Human-readable labels for each template type (used by the frontend config UI). */
export const EMAIL_TEMPLATE_TYPE_LABELS: Record<EmailTemplateType, string> = {
  [EmailTemplateType.LEAVE_APPLY]: 'Leave Application',
  [EmailTemplateType.LEAVE_APPROVE]: 'Leave Approved',
  [EmailTemplateType.LEAVE_REJECT]: 'Leave Rejected',
  [EmailTemplateType.AR_APPLY]: 'Attendance Regularization Submitted',
  [EmailTemplateType.AR_APPROVE]: 'Attendance Regularization Approved',
  [EmailTemplateType.AR_REJECT]: 'Attendance Regularization Rejected',
  [EmailTemplateType.BIRTHDAY]: 'Birthday Greeting',
  [EmailTemplateType.WORK_ANNIVERSARY]: 'Work Anniversary',
  [EmailTemplateType.RESET_PASSWORD_OTP]: 'Password Reset OTP',
  [EmailTemplateType.DAILY_AR_REMINDER]: 'Daily AR Reminder',
  [EmailTemplateType.MONTHLY_AR_REMINDER]: 'Monthly AR Reminder',
  [EmailTemplateType.MONTHLY_TIMESHEET_REMINDER]: 'Monthly Timesheet Reminder',
  [EmailTemplateType.USER_REQUEST]: 'User Limit Request',
};
