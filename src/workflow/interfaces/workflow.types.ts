import { Types } from "mongoose";
import {
  ApprovalRequestType,
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
} from "../../common/enum/workflow.enum";

export interface InitializeWorkflowParams {
  requestType: ApprovalRequestType;
  requestId: Types.ObjectId | string;
  employeeId: Types.ObjectId;
  requestedBy: Types.ObjectId;
  summary?: string;
  metadata?: Record<string, unknown>;
}

export interface WorkflowStepAssignment {
  sequence: number;
  role: WorkflowRole;
  isOptional: boolean;
  fallbackRole?: WorkflowRole;
  approverId?: Types.ObjectId | null;
  approverName?: string | null;
}

export interface WorkflowTransitionResult {
  statusCode: WorkflowStatusCode;
  statusLabel: string;
  currentApproverIds: Types.ObjectId[];
  currentSequence: number;
  completed: boolean;
  rejected: boolean;
  nextRole?: WorkflowRole;
}

export interface PerformWorkflowActionParams {
  requestType: ApprovalRequestType;
  requestId: Types.ObjectId | string; // Accept both for backward compatibility
  actorId: Types.ObjectId;
  actorRole: WorkflowRole;
  decision: WorkflowDecision;
  remarks?: string;
}
