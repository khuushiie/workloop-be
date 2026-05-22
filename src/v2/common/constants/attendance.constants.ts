/**
 * Attendance Status Enum
 *
 * Represents the possible statuses for an attendance record.
 * Used across the entire V2 application for attendance-related operations.
 */
export enum AttendanceStatus {
  /** User has not checked in yet */
  NOT_CHECKED_IN = 'not_checked_in',
  /** User is present (worked 7+ hours) */
  PRESENT = 'present',
  /** User was absent (worked less than 4 hours) */
  ABSENT = 'absent',
  /** User worked half day (4-7 hours) */
  HALF_DAY = 'half_day',
}

/**
 * Break Type Enum
 *
 * Represents the types of breaks an employee can take
 */
export enum BreakType {
  LUNCH = 'lunch',
  TEA = 'tea',
  PERSONAL = 'personal',
}

/**
 * Attendance status labels for display
 */
export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  [AttendanceStatus.NOT_CHECKED_IN]: 'Not Checked In',
  [AttendanceStatus.PRESENT]: 'Present',
  [AttendanceStatus.ABSENT]: 'Absent',
  [AttendanceStatus.HALF_DAY]: 'Half Day',
};

/**
 * Work hours thresholds for status calculation
 */
export const WORK_HOURS_THRESHOLDS = {
  /** Minimum hours for full day (Present) */
  FULL_DAY: 7,
  /** Minimum hours for half day */
  HALF_DAY: 4,
} as const;

/**
 * Leave Status Codes for attendance report
 * These map to MasterConfig filterCode values
 */
export enum LeaveStatusCode {
  /** Earned Leave */
  EL = 'EL',
  /** Sick Leave */
  SL = 'SL',
  /** Leave Without Pay */
  LWP = 'LWP',
  /** Compensatory Leave */
  CPL = 'CPL',
  /** Optional Holiday */
  OH = 'OH',
  /** Work From Home */
  WFH = 'WFH',
  /** Flexi Weekend Leave */
  FWL = 'FWL',
}

/**
 * Attendance Report Status Codes
 * Used for daily attendance status in reports
 */
export enum AttendanceReportStatusCode {
  /** Present - full day */
  P = 'P',
  /** Absent */
  A = 'A',
  /** Half Day (attendance-based) */
  HD = 'HD',
  /** Late check-in */
  LATE = 'LATE',
  /** Not Marked - no attendance record */
  NM = 'NM',
  /** Earned Leave */
  EL = 'EL',
  /** Sick Leave */
  SL = 'SL',
  /** Leave Without Pay */
  LWP = 'LWP',
  /** Compensatory Leave */
  CPL = 'CPL',
  /** Optional Holiday */
  OH = 'OH',
  /** Work From Home */
  WFH = 'WFH',
  /** Flexi Weekend Leave */
  FWL = 'FWL',
  /** Half Present + Half Earned Leave */
  P_EL = 'P/EL',
  /** Half Present + Half Sick Leave */
  P_SL = 'P/SL',
  /** Half Present + Half Leave Without Pay */
  P_LWP = 'P/LWP',
  /** Half Present + Half Compensatory Leave */
  P_CPL = 'P/CPL',
  /** Half Present + Half Work From Home */
  P_WFH = 'P/WFH',
  /** Half Day Earned Leave (No Check-in) */
  HD_EL = 'HD/EL',
  /** Half Day Sick Leave (No Check-in) */
  HD_SL = 'HD/SL',
  /** Half Day Leave Without Pay (No Check-in) */
  HD_LWP = 'HD/LWP',
  /** Half Day Compensatory Leave (No Check-in) */
  HD_CPL = 'HD/CPL',
  /** Half Day Work From Home (No Check-in) */
  HD_WFH = 'HD/WFH',
}

/**
 * Labels for attendance report status codes
 */
export const ATTENDANCE_REPORT_STATUS_LABELS: Record<string, string> = {
  P: 'Present',
  A: 'Absent',
  HD: 'Half Day',
  LATE: 'Late',
  NM: 'Not Marked',
  EL: 'Earned Leave',
  SL: 'Sick Leave',
  LWP: 'Leave Without Pay',
  CPL: 'Compensatory Leave',
  OH: 'Optional Holiday',
  WFH: 'Work From Home',
  FWL: 'Flexi Weekend Leave',
  'P/EL': 'Half Present + Half EL',
  'P/SL': 'Half Present + Half SL',
  'P/LWP': 'Half Present + Half LWP',
  'P/CPL': 'Half Present + Half CPL',
  'P/WFH': 'Half Present + Half WFH',
  'HD/EL': 'Half Day EL (No Check-in)',
  'HD/SL': 'Half Day SL (No Check-in)',
  'HD/LWP': 'Half Day LWP (No Check-in)',
  'HD/CPL': 'Half Day CPL (No Check-in)',
  'HD/WFH': 'Half Day WFH (No Check-in)',
};
