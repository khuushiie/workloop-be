import {
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
  WorkflowStatusDisplayMap,
} from "../common/enum/workflow.enum";

export interface StatusDescriptor {
  code: WorkflowStatusCode;
  label: string;
}

export class WorkflowStatusMapper {
  static pendingForRole(
    role: WorkflowRole,
    approverName?: string | null,
  ): StatusDescriptor {
    switch (role) {
      case WorkflowRole.REQUESTER:
        return {
          code: WorkflowStatusCode.PENDING_L1,
          label: WorkflowStatusDisplayMap[WorkflowStatusCode.PENDING_L1],
        };
      case WorkflowRole.REPORTING_MANAGER:
        return {
          code: WorkflowStatusCode.PENDING_L1,
          label: approverName
            ? `Pending with L1-${approverName}`
            : WorkflowStatusDisplayMap[WorkflowStatusCode.PENDING_L1],
        };
      case WorkflowRole.FUNCTIONAL_MANAGER:
        return {
          code: WorkflowStatusCode.PENDING_L2,
          label: approverName
            ? `Pending with L2-${approverName}`
            : WorkflowStatusDisplayMap[WorkflowStatusCode.PENDING_L2],
        };
      case WorkflowRole.ADMIN_POOL:
      default:
        return {
          code: WorkflowStatusCode.PENDING_ADMIN,
          label: WorkflowStatusDisplayMap[WorkflowStatusCode.PENDING_ADMIN],
        };
    }
  }

  static decisionForRole(
    role: WorkflowRole,
    decision: WorkflowDecision,
    actorName?: string | null,
  ): StatusDescriptor {
    switch (decision) {
      case WorkflowDecision.APPROVED:
        // For admin approval, use simple "approved" status
        return {
          code: WorkflowStatusCode.APPROVED,
          label: WorkflowStatusDisplayMap[WorkflowStatusCode.APPROVED],
        };
      case WorkflowDecision.REJECTED:
        if (role === WorkflowRole.REPORTING_MANAGER) {
          return {
            code: WorkflowStatusCode.REJECTED_L1,
            label: actorName
              ? `Rejected by L1-${actorName}`
              : WorkflowStatusDisplayMap[WorkflowStatusCode.REJECTED_L1],
          };
        }
        if (role === WorkflowRole.FUNCTIONAL_MANAGER) {
          return {
            code: WorkflowStatusCode.REJECTED_L2,
            label: actorName
              ? `Rejected by L2-${actorName}`
              : WorkflowStatusDisplayMap[WorkflowStatusCode.REJECTED_L2],
          };
        }
        // For admin rejection, use simple "rejected" status
        return {
          code: WorkflowStatusCode.REJECTED,
          label: WorkflowStatusDisplayMap[WorkflowStatusCode.REJECTED],
        };
      case WorkflowDecision.OVERRIDDEN:
        return {
          code: WorkflowStatusCode.APPROVED,
          label: WorkflowStatusDisplayMap[WorkflowStatusCode.APPROVED],
        };
      case WorkflowDecision.CANCELLED:
        return {
          code: WorkflowStatusCode.CANCELLED,
          label:
            role === WorkflowRole.REQUESTER
              ? "Pulledback"
              : WorkflowStatusDisplayMap[WorkflowStatusCode.CANCELLED],
        };
      default:
        return {
          code: WorkflowStatusCode.PENDING_ADMIN,
          label: WorkflowStatusDisplayMap[WorkflowStatusCode.PENDING_ADMIN],
        };
    }
  }
}
