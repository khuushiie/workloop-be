export enum ApprovalRequestType {
  ATTENDANCE_REGULARIZATION = "attendance_regularization",
  LEAVE = "leave",
  TIMESHEET = "timesheet",
}

export enum WorkflowRole {
  REQUESTER = "requester",
  REPORTING_MANAGER = "reporting_manager",
  FUNCTIONAL_MANAGER = "functional_manager",
  ADMIN_POOL = "admin_pool",
}

export enum WorkflowDecision {
  PENDING = "pending",
  APPROVED = "approved",
  REJECTED = "rejected",
  SKIPPED = "skipped",
  CANCELLED = "cancelled",
  OVERRIDDEN = "overridden",
}

export enum WorkflowInstanceStatus {
  PENDING = "pending",
  COMPLETED = "completed",
  CANCELLED = "cancelled",
  REJECTED = "rejected",
}

export enum WorkflowStatusCode {
  PENDING_L1 = "pending_l1",
  PENDING_L2 = "pending_l2",
  PENDING_ADMIN = "pending_admin",
  APPROVED = "approved",
  APPROVED_ADMIN = "approved_admin",
  REJECTED = "rejected",
  REJECTED_L1 = "rejected_l1",
  REJECTED_L2 = "rejected_l2",
  REJECTED_ADMIN = "rejected_admin",
  CANCELLED = "cancelled",
}

export const WorkflowStatusDisplayMap: Record<WorkflowStatusCode, string> = {
  [WorkflowStatusCode.PENDING_L1]: "Pending with L1",
  [WorkflowStatusCode.PENDING_L2]: "Pending with L2",
  [WorkflowStatusCode.PENDING_ADMIN]: "Pending with Admin",
  [WorkflowStatusCode.APPROVED]: "Approved",
  [WorkflowStatusCode.APPROVED_ADMIN]: "Approved",
  [WorkflowStatusCode.REJECTED]: "Rejected",
  [WorkflowStatusCode.REJECTED_L1]: "Rejected by L1",
  [WorkflowStatusCode.REJECTED_L2]: "Rejected by L2",
  [WorkflowStatusCode.REJECTED_ADMIN]: "Rejected",
  [WorkflowStatusCode.CANCELLED]: "Cancelled",
};
