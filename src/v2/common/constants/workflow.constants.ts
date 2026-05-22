/**
 * Workflow V2 Constants
 *
 * Centralized enums and constants for the dynamic group-based approval workflow system.
 * All workflow-related types should be imported from here.
 */

/**
 * Decisions that can be made on a workflow step
 */
export enum WorkflowDecision {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  SKIPPED = 'skipped',
  CANCELLED = 'cancelled',
}

/**
 * Human-readable labels for workflow decisions
 */
export const WORKFLOW_DECISION_LABELS: Record<WorkflowDecision, string> = {
  [WorkflowDecision.PENDING]: 'Pending',
  [WorkflowDecision.APPROVED]: 'Approved',
  [WorkflowDecision.REJECTED]: 'Rejected',
  [WorkflowDecision.SKIPPED]: 'Skipped',
  [WorkflowDecision.CANCELLED]: 'Cancelled',
};

/**
 * Dynamic workflow status constants.
 * Status is now dynamically generated from the sequence number.
 * These are the terminal/fixed statuses.
 */
export const WorkflowStatus = {
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
  PULLED_BACK: 'pulled-back',
} as const;

/**
 * Generate a pending status string for a given sequence number.
 * e.g. pending_seq_1, pending_seq_2
 */
export function pendingStatusForSequence(sequence: number): string {
  return `pending_seq_${sequence}`;
}

/**
 * Check if a status string represents a pending state
 */
export function isPendingStatus(status: string): boolean {
  return status.startsWith('pending_seq_');
}

/**
 * Extract sequence number from a pending status string.
 * Returns null if status is not a pending status.
 */
export function sequenceFromPendingStatus(status: string): number | null {
  if (!isPendingStatus(status)) return null;
  const parts = status.split('_');
  const seq = parseInt(parts[parts.length - 1]!, 10);
  return isNaN(seq) ? null : seq;
}

/**
 * All terminal workflow statuses (workflow is completed)
 */
export const TERMINAL_WORKFLOW_STATUSES: string[] = [
  WorkflowStatus.APPROVED,
  WorkflowStatus.REJECTED,
  WorkflowStatus.CANCELLED,
  WorkflowStatus.PULLED_BACK,
];

/**
 * Human-readable labels for terminal statuses
 */
export const WORKFLOW_STATUS_LABELS: Record<string, string> = {
  [WorkflowStatus.APPROVED]: 'Approved',
  [WorkflowStatus.REJECTED]: 'Rejected',
  [WorkflowStatus.CANCELLED]: 'Cancelled',
  [WorkflowStatus.PULLED_BACK]: 'Pulled Back',
};

/**
 * Generate a human-readable label for a workflow status.
 * For pending statuses, uses the group name.
 * For terminal statuses, uses fixed labels.
 */
export function statusLabelFor(status: string, groupName?: string): string {
  // Terminal statuses
  if (WORKFLOW_STATUS_LABELS[status]) {
    return WORKFLOW_STATUS_LABELS[status]!;
  }
  // Pending statuses → "Pending with <GroupName>"
  if (isPendingStatus(status) && groupName) {
    return `Pending with ${groupName}`;
  }
  return status;
}

/**
 * Semantic status categories for API filtering (accordion grouping).
 * Use these instead of enum of concrete status codes for dynamic workflows.
 */
export enum WorkflowQueryStatus {
  PENDING = 'pending',
  HISTORY = 'history',
}

/**
 * Feature flag keys for workflow-related features
 */
export const WorkflowFeatureFlags = {
  LEAVE_WORKFLOW: 'leave_workflow',
  AR_WORKFLOW: 'ar_workflow',
  TIMESHEET_WORKFLOW: 'timesheet_workflow',
  GAME_BOOKING_WORKFLOW: 'game_booking_workflow',
  USER_DOCUMENT_WORKFLOW: 'user_document_workflow',
} as const;

export type WorkflowFeatureFlagKey =
  (typeof WorkflowFeatureFlags)[keyof typeof WorkflowFeatureFlags];

/**
 * Types of approval groups.
 * STANDARD groups have static members. Dynamic groups resolve members at runtime
 * from the requester's manager hierarchy.
 */
export enum ApprovalGroupType {
  STANDARD = 'standard',
  REPORTING_AUTHORITY = 'reporting_authority',
  FUNCTIONAL_AUTHORITY = 'functional_authority',
}

export const SYSTEM_GROUP_DEFINITIONS: Record<
  ApprovalGroupType.REPORTING_AUTHORITY | ApprovalGroupType.FUNCTIONAL_AUTHORITY,
  { name: string; description: string }
> = {
  [ApprovalGroupType.REPORTING_AUTHORITY]: {
    name: 'Reporting Authority',
    description: 'System group — dynamically resolves to the reporting manager of the requester.',
  },
  [ApprovalGroupType.FUNCTIONAL_AUTHORITY]: {
    name: 'Functional Authority',
    description: 'System group — dynamically resolves to the functional manager of the requester.',
  },
};
