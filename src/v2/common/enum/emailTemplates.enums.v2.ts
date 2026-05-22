export enum EmailTemplatesV2 {
  LEAVE_APPLY = 'leaveApplyTemplate.hbs',
  LEAVE_APPROVE = 'leaveApproveTemplate.hbs',
  LEAVE_REJECT = 'leaveRejectTemplate.hbs',

  // Events & Celebrations
  BIRTHDAY = 'birthdayEmailTemplate.hbs',
  WORK_ANNIVERSARY = 'workAnniversaryTemplate.hbs',

  // Attendance Regularization (AR)
  ATTENDANCE_REGULARIZATION_APPLY = 'attendanceRegularizationTemplate.hbs',
  ATTENDANCE_REGULARIZATION_APPROVE = 'attendanceRegularizationApproveTemplate.hbs',
  ATTENDANCE_REGULARIZATION_REJECT = 'attendanceRegularizationRejectTemplate.hbs',

  // Reminders
  MONTHLY_AR_REMINDER = 'monthlyARReminderTemplate.hbs',
  MONTHLY_TIMESHEET_REMINDER = 'monthlyTimesheetReminderTemplate.hbs',
  DAILY_AR_REMINDER = 'dailyARReminderTemplate.hbs',

  // Reset Password
  RESET_PASSWORD_OTP = 'resetPasswordOTPTemplate.hbs',

  // Organization
  USER_REQUEST = 'userRequestTemplate.hbs',
  // Onboarding
  WELCOME_NEW_JOINER = 'welcomeNewJoinerTemplate.hbs',
  NEW_JOINER_ANNOUNCEMENT = 'newJoinerAnnouncementTemplate.hbs',

  // Manual Wishes
  BIRTHDAY_WISH = 'birthdayWishTemplate.hbs',
  ANNIVERSARY_WISH = 'anniversaryWishTemplate.hbs',
}
