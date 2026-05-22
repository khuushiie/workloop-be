/**
 * Leave V2 Constants
 *
 * Centralized enums and constants for leave-related functionality.
 */

/**
 * Leave type filter codes from MasterConfig
 * These codes identify special leave types that have different rules
 */
export enum LeaveTypeFilterCode {
  LEAVE_WITHOUT_PAY = 'lwp',
  WORK_FROM_HOME = 'wfh',
  WORK_FROM_HOME_ALT = 'work_from_home',
  OPTIONAL_HOLIDAY = 'optional_holiday',
  OPTIONAL_HOLIDAY_ALT = 'optional holiday',
}

/**
 * Helper function to check if a filter code matches optional holiday
 */
export function isOptionalHoliday(filterCode: string | undefined | null): boolean {
  if (!filterCode) return false;
  const code = filterCode.toLowerCase();
  return (
    code === LeaveTypeFilterCode.OPTIONAL_HOLIDAY ||
    code === LeaveTypeFilterCode.OPTIONAL_HOLIDAY_ALT
  );
}

/**
 * Helper function to check if a filter code matches leave without pay
 */
export function isLeaveWithoutPay(filterCode: string | undefined | null): boolean {
  if (!filterCode) return false;
  return filterCode.toLowerCase() === LeaveTypeFilterCode.LEAVE_WITHOUT_PAY;
}

/**
 * Helper function to check if a filter code matches work from home (no balance check/deduction)
 */
export function isWorkFromHome(filterCode: string | undefined | null): boolean {
  if (!filterCode) return false;
  const code = filterCode.toLowerCase();
  return (
    code === LeaveTypeFilterCode.WORK_FROM_HOME || code === LeaveTypeFilterCode.WORK_FROM_HOME_ALT
  );
}
