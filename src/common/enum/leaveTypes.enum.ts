export enum LeaveTypesEnum {
  EARNED = "earned",
  SICK = "sick",
  LWP = "lwp",
  WFH = "wfh",
  FLEXI_WEEKEND = "flexi_weekend",
  OPTIONAL_HOLIDAY = "optional_holiday",
  COMPENSATORY_LEAVE = "compensatory_leave",
}

export type Leaves = `${LeaveTypesEnum}`;

export const LeaveTypeLabel: Record<LeaveTypesEnum, string> = {
  [LeaveTypesEnum.EARNED]: "Earned Leave",
  [LeaveTypesEnum.SICK]: "Sick Leave",
  [LeaveTypesEnum.LWP]: "Leave Without Pay",
  [LeaveTypesEnum.WFH]: "Work From Home",
  [LeaveTypesEnum.FLEXI_WEEKEND]: "Flexi Weekend Leave",
  [LeaveTypesEnum.OPTIONAL_HOLIDAY]: "Optional Holiday",
  [LeaveTypesEnum.COMPENSATORY_LEAVE]: "Compensatory Leave",
};

export enum LEAVE_APPROVAL_STATUS {
  PENDING = "pending",
  APPROVED = "approved",
  REJECTED = "rejected",
  CANCELLED = "cancelled",
}

export enum TransactionMode {
  CREDIT = "credit",
  DEBIT = "debit",
}
