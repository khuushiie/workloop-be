import { Types } from 'mongoose';
import { WorkflowDecision } from '../../common/constants/workflow.constants';

/**
 * Parameters for initializing a workflow instance
 */
export interface InitializeWorkflowParams {
  organizationId: string | null;
  moduleId: string | Types.ObjectId;
  requestId: string | Types.ObjectId;
  requesterId: string | Types.ObjectId;
  metadata?: Record<string, unknown>;
  /**
   * If true, creates a simplified admin-only approval flow (single step)
   * If false, uses the full multi-level workflow definition
   */
  useSimplifiedFlow?: boolean;
}

/**
 * Parameters for performing an action on a workflow
 */
export interface PerformActionParams {
  /** Provide EITHER instanceId (preferred) OR both moduleId+requestId */
  instanceId?: string | Types.ObjectId;
  moduleId?: string | Types.ObjectId;
  requestId?: string | Types.ObjectId;
  actorId: string | Types.ObjectId;
  decision: WorkflowDecision;
  remarks?: string;
}

/**
 * Resolved step assignment for a workflow
 */
export interface WorkflowStepAssignment {
  sequence: number;
  groupId: Types.ObjectId;
  groupName: string;
  groupType: string;
  canBeSkipped: boolean;
  memberIds: Types.ObjectId[];
}

/**
 * Result of a workflow state transition
 */
export interface WorkflowTransitionResult {
  status: string;
  statusLabel: string;
  currentActorIds: Types.ObjectId[];
  currentSequence: number;
  isCompleted: boolean;
  isRejected: boolean;
  isCancelled?: boolean;
}

/**
 * Workflow status info (minimal, for domain modules)
 */
export interface WorkflowStatusInfo {
  status: string;
  statusLabel: string;
  currentActorIds: string[];
  isCompleted: boolean;
  isRejected: boolean;
}

/**
 * Check if user can act result
 */
export interface CanUserActResult {
  canAct: boolean;
  groupId: Types.ObjectId | null;
  groupName: string | null;
}
