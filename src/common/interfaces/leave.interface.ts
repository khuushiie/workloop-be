import { Document } from "mongoose";
import {
  WorkflowDecision,
  WorkflowRole,
  WorkflowStatusCode,
} from "../enum/workflow.enum";

export interface ILeaveRequest {
  id: string;
  userId: string;
  userName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: WorkflowStatusCode;
  appliedDate: string;
  employeeId?: string;
  approvedBy?: string;
  approvedByName?: string;
  approvedDate?: string;
  rejectionReason?: string;
  department?: string;
  manager?: string;
  managerName?: string;
  currentApproverId?: string;
  currentApproverName?: string;
  statusLabel?: string;
  isHalfDay?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
  approvalHistory?: Array<{
    actorId?: string;
    actorName?: string;
    role: WorkflowRole;
    decision: WorkflowDecision;
    decidedAt: string;
    statusAfter: WorkflowStatusCode;
    statusLabelAfter?: string;
    remarks?: string;
  }>;
}

export interface ILeaveCredit {
  id: string;
  userId: string;
  userName: string;
  leaveType: string;
  credited: number;
  creditedOn: string;
  month: number;
  year: number;
  createdAt?: Date;
  updatedAt?: Date;
}
