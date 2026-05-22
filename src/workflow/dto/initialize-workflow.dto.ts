import { ApprovalRequestType } from "../../common/enum/workflow.enum";

export interface InitializeWorkflowDto {
  requestType: ApprovalRequestType;
  requestId: string;
  employeeId: string;
  submittedBy: string;
  context?: Record<string, unknown>;
}
