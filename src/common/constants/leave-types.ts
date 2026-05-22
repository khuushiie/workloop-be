// Canonical leave type codes used across the app. Values must match Filters (categoryCode: 'leave_type')
export const LEAVE_TYPE_EARNED = "earned";
export const LEAVE_TYPE_SICK = "sick";
export const LEAVE_TYPE_LWP = "lwp";
export const LEAVE_TYPE_WFH = "wfh";
export const LEAVE_TYPE_FLEXI_WEEKEND = "flexi_weekend";
export const LEAVE_TYPE_OPTIONAL_HOLIDAY = "optional_holiday";

// Aliases accepted at APIs and normalized to canonical codes
export const LEAVE_TYPE_ALIAS_MAP: Record<string, string> = {
  lwp: LEAVE_TYPE_LWP,
};

export type LeaveTypeCode = string;
