import {
  ApprovalRequestType,
  WorkflowDecision,
} from "../../common/enum/workflow.enum";

export interface WorkflowActionDto {
  requestType: ApprovalRequestType;
  requestId: string;
  actorId: string;
  remarks?: string;
  decision: WorkflowDecision;
  targetSequence?: number;
}
