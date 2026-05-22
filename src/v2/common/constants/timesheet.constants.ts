import { isPendingStatus, WorkflowStatus } from './workflow.constants';

/**
 * Timesheet status: draft (not submitted) or workflow status
 */
export const TIMESHEET_DRAFT = 'draft' as const;

export type TimesheetStatusCode = typeof TIMESHEET_DRAFT | string;

export const TIMESHEET_STATUS_VALUES: string[] = [
  TIMESHEET_DRAFT,
  WorkflowStatus.APPROVED,
  WorkflowStatus.REJECTED,
  WorkflowStatus.CANCELLED,
  WorkflowStatus.PULLED_BACK,
];

/**
 * Check if a timesheet status is a pending status.
 * Uses dynamic pending detection instead of hardcoded status codes.
 */
export function isTimesheetPendingStatus(status: string): boolean {
  return isPendingStatus(status) || status === 'submitted';
}

/** Pending statuses (awaiting approval) – for direct comparisons, use isTimesheetPendingStatus() */
export const TIMESHEET_PENDING_STATUSES: string[] = ['submitted'];

/** String values for pending approval (for countDocuments $in). Uses regex matching. */
export const TIMESHEET_PENDING_APPROVAL_STATUS_VALUES: string[] = ['submitted'];

export enum TimesheetQueryStatus {
  DRAFT = 'draft',
  PENDING = 'pending',
  HISTORY = 'history',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}
