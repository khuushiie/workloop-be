import {
  ApprovalRequestType,
  WorkflowRole,
} from "../common/enum/workflow.enum";

export const DEFAULT_WORKFLOW_DEFINITIONS = [
  {
    requestType: ApprovalRequestType.ATTENDANCE_REGULARIZATION,
    isActive: true,
    steps: [
      {
        sequence: 1,
        role: WorkflowRole.REPORTING_MANAGER,
        isOptional: true,
        fallbackRole: WorkflowRole.ADMIN_POOL,
      },
      {
        sequence: 2,
        role: WorkflowRole.FUNCTIONAL_MANAGER,
        isOptional: true,
        fallbackRole: WorkflowRole.ADMIN_POOL,
      },
    ],
  },
  {
    requestType: ApprovalRequestType.LEAVE,
    isActive: true,
    steps: [
      {
        sequence: 1,
        role: WorkflowRole.REPORTING_MANAGER,
        isOptional: true,
        fallbackRole: WorkflowRole.ADMIN_POOL,
      },
      {
        sequence: 2,
        role: WorkflowRole.FUNCTIONAL_MANAGER,
        isOptional: true,
        fallbackRole: WorkflowRole.ADMIN_POOL,
      },
    ],
  },
  {
    requestType: ApprovalRequestType.TIMESHEET,
    isActive: true,
    steps: [
      {
        sequence: 1,
        role: WorkflowRole.REPORTING_MANAGER,
        isOptional: true,
        fallbackRole: WorkflowRole.ADMIN_POOL,
      },
      {
        sequence: 2,
        role: WorkflowRole.FUNCTIONAL_MANAGER,
        isOptional: true,
        fallbackRole: WorkflowRole.ADMIN_POOL,
      },
    ],
  },
] as const;

export type DefaultWorkflowConfig =
  (typeof DEFAULT_WORKFLOW_DEFINITIONS)[number];
